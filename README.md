# ndoshta deal finder

A private price-check tool for buying and selling computers and parts. You sign in with a username and password. It installs on a phone like an app.

- **Live listings:** searches eBay, Facebook Marketplace, Google Shopping, Amazon and Walmart through SerpApi. Each result shows the seller's photo, title, description, site, price and whether it sold, is for sale or is an auction.
- **AI search (ChatGPT):** asks ChatGPT to search the web (sold listings, forums, stores) and answer with a low, typical and high price, with its sources.
- **Photo check:** take or upload photos of one or more items. ChatGPT names each item, rates its condition from the photo, estimates its value and writes a short evaluation, with things to check.
- **Mismatch flags:** marks listings that are not the same item, such as a different variant, for parts, a lot or a box only. You can hide them.
- **Is my price worth it?** Compares your price with the typical sold price (or the asking price when nothing has sold) and gives a level: Excellent deal, Good deal, Fair price, A bit high or Overpriced. The Selling switch rewords the levels for a seller.
- **Label maker:** turns a model, specs, serial number or photos into an eBay title, specs, a description and a label image.
- **US · $ or EU · €:** the switch at the top picks the market. US searches ebay.com, amazon.com, Walmart and US Google Shopping in dollars. EU searches ebay.de, amazon.de and German Google Shopping in euros (Walmart is US only). AI answers follow the same market.

With no keys set, it runs on sample data so you can try the screens.

## Settings

Type these only into your host's settings (or a local `.env` file), never into chat or code. `.env.example` lists them all.

| Setting | What for | Where to get it |
|---|---|---|
| `APP_USER`, `APP_PASSWORD` | Your sign-in | You choose them |
| `SESSION_SECRET` | Keeps you signed in for 30 days across restarts | Any long random text (`openssl rand -hex 32`). Render makes one for you. |
| `APP_USERS` | Optional extra accounts, `name:password,name2:password2` | You choose them |
| `SERPAPI_KEY` | Live listings | https://serpapi.com/manage-api-key (free plan: 250 searches a month) |
| `OPENAI_API_KEY` | AI search, Photo check, mismatch flags, Label maker | https://platform.openai.com/api-keys (paid per use) |
| `FB_LOCATION`, `FB_LOCATION_EU` | Town for Facebook Marketplace searches | e.g. `Columbus, Ohio, United States` |

Models: `gpt-6.3-astra` for AI search, Photo check and labels, `gpt-6-luna` for mismatch flags. Change them with `OPENAI_MODEL` and `OPENAI_FAST_MODEL`.

## Sign-in

Every page and every API call needs a sign-in, except the sign-in page itself. After 10 wrong passwords from one address, sign-in pauses for 15 minutes. If no `APP_USER` and `APP_PASSWORD` are set, the site is open, which is only meant for trying it on your own computer.

Invitations come later. Accounts already go through `lib/auth.js` (`checkLogin`, `addUser`), so invitations only need a small database and an invite page, with no change to the tools.

## Costs and limits

- One live search uses one SerpApi search per site you pick. The default is eBay, Facebook Marketplace and Google Shopping, so 3 per search, about 80 item checks a month on the free plan. Google Shopping already includes offers from Amazon, Walmart, Newegg and other stores.
- The same search within 12 hours reuses the saved result and costs nothing.
- Each account has daily limits (60 live searches, 30 AI searches, 30 photo checks, 40 labels), and the whole site stops at 30 SerpApi calls and 200 OpenAI calls a day. That way a stolen password or a stuck script can't run up a bill. Change them with the `LIMIT_*`, `SERP_DAILY_LIMIT` and `OPENAI_DAILY_LIMIT` settings. Counters reset at midnight UTC.
- SerpApi no longer offers an eBay "sold listings" filter. Sold prices come from Facebook Marketplace items marked sold and from eBay listings that show how many sold. AI search also reads sold-price pages across the web.
- GovDeals and HiBid have no data feed. AI search can still find them.

## Run it on a computer

Needs Node.js 20 or newer.

```
npm install
cp .env.example .env     # then fill in the settings
node --env-file=.env server.js
```

Open http://localhost:3000.

## Put it online

**Render (simplest):** on https://render.com choose New > Blueprint and pick this repository. `render.yaml` sets everything up, and Render asks you for the sign-in and the keys. The Starter plan ($7 a month) stays awake; the free plan sleeps after 15 minutes.

**Your own web host:** this works only if the host can run Node.js apps (in cPanel, look for "Setup Node.js App"). PHP-only hosting can't run it.

To use your own address, add a custom domain such as `app.ndoshta.com` on the host, then add the CNAME record it shows to your domain's DNS. Your WordPress site stays as it is and can link to it.

## Install on a phone

Open the site in Safari (iPhone) or Chrome (Android), sign in, and choose **Add to Home Screen** (Chrome may offer **Install app**). It opens full screen with its own icon, and the camera button in Photo check opens the phone camera.

## Tests

```
npm test
```
