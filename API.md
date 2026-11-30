# API the page expects

Base `https://<bot-host>/api/v1`, JSON, UTF-8. Every request carries `Authorization: tma <initData>` and, only when the user has several stores, `X-Store-Id`. The server validates `initData`, derives store and role from the Telegram user id, and checks the role per route.

Money values are plain numbers in major units (95, 1234.5), never minor units. Timestamps are ISO 8601. Dates (offers) are `YYYY-MM-DD`.

Errors: `{ "error": "code", "message_ar": "نص مناسب للمالك" }` with 400, 401, 403, 404, 409, 413 or 429. The page shows `message_ar` as is, so it must be plain Arabic. If it is missing the page uses its own text for that status.

Routes marked **(added)** are not in the spec table but the screens need them. Names may change, keep the behaviour.

## GET /me

```json
{
  "user": { "id": 123, "name": "أحمد" },
  "store": { "id": "s1", "name": "بقالة الأمل", "currency": "SAR" },
  "stores": [{ "id": "s1", "name": "بقالة الأمل" }],
  "role": "owner",
  "features": { "orders": false, "conversations": false, "offer_dates": false },
  "low_stock_threshold": 5,
  "support_contact": "@support_username"
}
```

`stores` is only needed when the user belongs to more than one store (the page then asks which one and sends `X-Store-Id`). `role` is `owner`, `manager` or `staff`. `support_contact` is optional and shown on the help screen.

## Products

Product object:

```json
{
  "id": "p1", "name": "سكر 1 كيلو", "price": 95, "stock": 40, "category": "بقالة",
  "features": "سكر أبيض ناعم", "offer": "خصم 10%", "offer_percent": 10,
  "offer_starts": "2026-12-01", "offer_ends": "2026-12-31",
  "image": "https://…/abc123.webp", "active": true,
  "version": 7, "updated_at": "2026-11-30T12:00:00Z"
}
```

`features` maps to `products.description`. `offer_*` fields are optional until the offer columns exist.

- `GET /products?query=&category=&low_stock=1&has_offer=1&no_image=1&cursor=&limit=` returns `{ "items": [...], "next_cursor": null, "total": 123, "categories": ["بقالة"] }`. `limit` defaults to 50, max 200. The page first reads everything in pages of 200 (up to 2000) and filters locally; only if more remain does it send the filter parameters.
- `POST /products` body `{ name, price, stock, category, features, offer, active, image? }` returns the product. `image` is an optional link.
- `GET /products/{id}` returns the product.
- `PATCH /products/{id}` same body plus `version`. 409 when the version is stale. Returns the product with the new `version`.
- `DELETE /products/{id}` owner only.
- `POST /products/{id}/image` multipart, field `file`, WebP or JPEG up to 1 MB. Server stores it and sets the image to a stable HTTPS URL. `DELETE` on the same path removes it.

## Imports

- `POST /imports` multipart, field `file` (`.csv` or `.xlsx`). Replaces the store's pending batch. Returns `{ "id": "b1" }` (a summary may be included, the page reads it from the preview call).
- `GET /imports/{id}?page=1` returns:

```json
{
  "page": 1, "pages": 3,
  "summary": { "total": 23, "ready": 20, "rejected": 3,
               "ignored_columns": ["ملاحظات"], "expires_at": "2026-12-01T12:00:00Z" },
  "rows": [
    { "n": 3, "ok": false, "field": "price", "reason": "السعر غير صحيح",
      "name": "زيت", "price": "abc", "stock": 5 },
    { "n": 2, "ok": true, "name": "سكر", "price": 95, "stock": 40,
      "category": "بقالة", "features": "", "offer": "", "image": "" }
  ]
}
```

10 rows per page, `n` is the sheet row (header is row 1). `reason` is plain Arabic. `field` (optional) tells the page which field to preselect in the fix form.
- `PATCH /imports/{id}/rows/{n}` body `{ "field": "price", "value": "95 جنيه" }` (raw text, the server parses it like the chat flow). 404 or 409 when the batch is no longer the latest.
- `POST /imports/{id}/confirm` returns `{ "added": 12, "updated": 8, "skipped": 3 }`.
- `DELETE /imports/{id}` cancels.

## Offers

`POST /offers/bulk`:

```json
{ "ids": ["p1", "p2"], "offer": { "text": "خصم رمضان", "percent": 10, "starts": "2026-12-01", "ends": "2026-12-31" } }
{ "ids": ["p1", "p2"], "clear": true }
```

Returns `{ "updated": 2 }`. `percent`, `starts` and `ends` may be null (the page only sends them when `features.offer_dates` is true).

## Orders (when `features.orders`)

- `GET /orders?status=new|preparing|delivered|cancelled&cursor=&limit=` returns `{ "items": [{ "id", "ref", "status", "customer_label", "total", "created_at" }], "next_cursor": null }`. `customer_label` is a first name or a masked phone such as `+249 91•• ••123`.
- `GET /orders/{id}` returns the same fields plus `items: [{ name, qty, price }]`, `note`, `conversation_id` (optional, enables the message button) and `phone` (full number, **owner only**; omit it for other roles).
- `PATCH /orders/{id}/status` body `{ "status": "preparing" }`. Write an audit entry.

## Conversations (when `features.conversations`)

- `GET /conversations?limit=` returns `{ "items": [{ "id", "customer_label", "summary", "unresolved", "last_at" }] }`.
- `GET /conversations/{id}` returns `{ "id", "customer_id", "customer_label", "summary", "messages": [{ "from": "customer|bot|owner|staff", "text", "at" }] }`. The page shows the last 30.
- `POST /conversations/{id}/reply` **(added)** body `{ "text" }`. The bot relays it to the customer. Owner and manager only.
- `GET /questions` returns `{ "items": [{ "id", "text", "customer_label", "created_at" }] }` (owner, manager).
- `POST /questions/{id}/answer` body `{ "text", "save_to_store_data": true }`.
- `DELETE /customers/{customer_id}/data` owner only, writes an audit entry.

## Staff (owner only)

- `GET /staff` returns `{ "items": [{ "id", "name", "username", "role": "owner|manager|staff", "status": "active|suspended|invited" }] }`.
- `POST /staff` body `{ "username": "name_without_at", "role": "manager|staff" }`.
- `PATCH /staff/{id}` **(added)** body `{ "status": "active|suspended" }`. Takes effect on the next request.
- `DELETE /staff/{id}` removes. Takes effect on the next request.
- `POST /staff/invites` body `{ "role": "manager|staff" }` returns `{ "link": "https://t.me/<bot>?startapp=…", "code": "…", "expires_at": "…" }`. Single use, 24 hours.

## Settings (owner only)

`GET /settings` and `PATCH /settings` use:

```json
{ "store_name": "بقالة الأمل", "currency": "SAR", "low_stock_threshold": 5,
  "working_hours": "كل يوم 9 ص إلى 10 م", "reply_language": "ar" }
```

`reply_language` is `ar`, `en` or `auto`. PATCH returns the saved settings.

## CORS

Allow only the exact page origin, methods `GET, POST, PATCH, DELETE`, headers `Authorization, Content-Type, X-Store-Id`. No wildcard, no cookies.
