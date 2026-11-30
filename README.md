# لوحة المتجر: Telegram Mini App

Static owner dashboard for the Ehsan bot. Plain HTML, CSS and JS. No framework, no server, no secrets.

```
index.html        page shell (strict CSP in a meta tag)
config.js         API_BASE and version, the only file you edit
strings.ar.js     every user-facing string
styles.css        theme variables, RTL layout
app.js            all screens
build.mjs         copies to dist/, hashes css/js names, fills the CSP host
API.md            exact JSON the page expects from the bot
```

## One-time setup

1. **Point the page at the bot.** Edit `config.js` and set `API_BASE` to `https://<bot-host>/api/v1`.
2. **Deploy the page** (either one, both are free and give HTTPS):
   - GitHub Pages: push to `main`. Repo Settings, Pages, Source: GitHub Actions. The workflow in `.github/workflows/pages.yml` runs `node build.mjs` and publishes `dist/`.
   - Cloudflare Pages: connect the repo, build command `node build.mjs`, output directory `dist`. The generated `_headers` file adds the CSP header (including `frame-ancestors`) and cache rules.
3. **Copy the page URL** (for example `https://<user>.github.io/ehsan-owner-app/`).
4. **BotFather:** `/mybots`, pick the bot, Bot Settings, Menu Button, set the URL from step 3. The bot can also send an in-chat `web_app` button with the same URL.
5. **Bot side:** set CORS to the exact page origin (`https://<user>.github.io`, no path, no wildcard) and implement the routes in `API.md`.

The bot token never goes in this repo. The server validates `initData` with it.

## Local check

```
node build.mjs          # writes dist/
npx serve dist          # any static server
```

Outside Telegram the page shows "افتح اللوحة من داخل تليجرام". To test inside Telegram, use the Mini App test environment or a deployed preview URL.

## Roles

| | Owner | Manager | Staff |
|---|---|---|---|
| Products, import, images | yes | yes | no |
| Offers | yes | yes | no |
| Orders (view, change status) | yes | yes | yes |
| Conversations (view) | yes | yes | yes |
| Answer questions, reply to customers | yes | yes | no |
| Staff, settings, erase customer data | yes | no | no |

The page hides what a role cannot do. The server must still enforce it on every request.

## Tabs that depend on the bot

`GET /me` returns `features`. The Orders tab shows only when `features.orders` is true, the Conversations tab only when `features.conversations` is true. Offer dates and percent show only when `features.offer_dates` is true. Until the bot side has those tables, leave them false and nothing broken is shown.

## Decisions worth knowing

- **One accent colour.** Background, text, hint and field colours follow the Telegram theme. The accent stays deep green (`#1f6b4f`, lighter in dark mode), and the native main button is set to the same green.
- **initData lives in memory only.** On a 401 the page re-reads it once, then shows the session-ended screen. Writes older than the server's limit (1 hour in the spec) end the session the same way, so unsaved edits are lost; the edit screens ask before discarding.
- **Products are filtered on the phone up to 2000 items.** Past that the page switches to server search with 50 per page. The offers screen loads at most 2000 products.
- **Photos are resized on the phone** (1024 px longest side, WebP or JPEG, about 300 KB) before upload. Re-encoding also removes metadata.
- **Sample CSV download** uses a normal browser download. Some Telegram builds on iOS handle that poorly; if so, owners can build the file from the column list shown on the import screen.
- **No innerHTML anywhere.** All text goes through `textContent`.

## Acceptance checklist

Mapped to section 11 of the spec: items 1, 2, 4, 5, 6, 8 and 10 are covered by the page itself and need a bot to try. Items 3, 7 and 8 (server side) and 11 depend on the bot. Item 9: run `gzip -c dist/*.js dist/*.css | wc -c` (about 23 KB for everything except Telegram's own script).

Before the first push, run a secret scan (`gitleaks detect` or the GitHub secret scanning tool). The repo should contain no tokens, no `.env`, and no real bot host other than the public API URL in `config.js`.
