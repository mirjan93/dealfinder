# Dealfinder

A private price-check tool for buying and selling computers and parts.

- **Live listings:** searches eBay, Facebook Marketplace, Google Shopping, Amazon and Walmart through SerpApi. Each result shows the seller's photo, title, description, site, price and whether it is Sold, Asking or an Auction.
- **Mismatch flags:** AI marks listings that are not the same item, such as a different variant, for parts, a lot or a box only. You can hide them.
- **Is my price worth it?** Compares your price with the median sold price (or the asking price when nothing has sold) and gives a level: Excellent deal, Good deal, Fair price, A bit high, Overpriced. The Selling switch rewords the levels for a seller.
- **AI web search:** a second mode that searches the web like ChatGPT or Claude would and answers with a price range and its sources.
- **Label maker:** turns a model, specs, serial or photos into an eBay title, specs, a description and a label image.

With no keys set, it runs on demo data so you can try the screen.

## Keys it needs

| Setting | What for | Where to get it |
|---|---|---|
| `SERPAPI_KEY` | Live listings | https://serpapi.com/manage-api-key (free plan: 250 searches a month) |
| `ANTHROPIC_API_KEY` | AI web search, mismatch flags, label maker | https://platform.claude.com (paid per use) |
| `APP_USER`, `APP_PASSWORD` | Keeps the site private with a sign-in prompt | You choose them |
| `FB_LOCATION` | Town for Facebook Marketplace searches | e.g. `Columbus, Ohio, United States` |

## How many searches it uses

One live search uses one SerpApi search per site you tick in the side panel. The default is eBay, Facebook Marketplace and Google Shopping, so 3 per search, about 80 item checks a month on the free plan. Google Shopping already includes offers from Amazon, Walmart, Newegg and other stores. The same search within 12 hours reuses the saved result and uses no searches. The side panel shows how many searches are left.

## Limits

- SerpApi no longer offers an eBay "sold listings" filter. Sold prices come from Facebook Marketplace items marked sold, and from eBay listings that show how many units sold. AI web search mode also reads sold-price pages across the web.
- GovDeals and HiBid have no data feed. AI web search mode can still find them.

## Run it on a computer

Needs Node.js 20 or newer.

```
npm install
cp .env.example .env     # then fill in the keys
node --env-file=.env server.js
```

Open http://localhost:3000.

## Put it online (Render, about $0 to $7 a month)

1. Put this folder in a private GitHub repository.
2. On https://render.com, click New > Web Service and pick the repository.
3. Build command `npm install`, start command `npm start`.
4. Under Environment, add the settings from the table above.
5. To use your own address, add a custom domain such as `app.ndoshta.com` in Render, then add the CNAME record it shows to your domain's DNS. Your WordPress site stays as it is and can link to it.

Render's free plan sleeps after 15 minutes without visits, so the first search after a break takes about a minute. The $7 plan stays awake.

## Install on a phone

Open the site in Safari (iPhone) or Chrome (Android) and choose **Add to Home Screen**. It opens like an app.

## Tests

```
npm test
```
