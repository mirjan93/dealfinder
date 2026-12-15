# Ndoshta

A private tool that tells you if a deal is worth it, and how much to offer. You sign in with a username and password, and it installs on a phone like an app.

Type a question, or send photos, screenshots, PDFs, Excel or CSV lists, several at once. Whatever you send is one check. The Brain reads it, finds every deal in it, and answers plainly:

- **One deal:** a verdict card with the level (Excellent, Good, OK be careful, Not worth it), what it sells for, a fast-sale price (under 2 weeks), how much to offer, and the reasons.
- **Several deals:** a summary line with the count per level, then a table with their price, offer up to and the verdict, best deal first. Tap a deal to open it in place.
- **Inside a deal:** "What's inside" lists each item (all closed until you tap one), the sources the price came from, an idea when it helps (for example, ask the seller to split the pallet), and the seller's contact details with Copy and Write offer.
- **Follow-ups** continue inside the same check.

### Quick check and deep check

- **Quick check (always):** ChatGPT (OpenAI API) reads what you sent and searches the web for real prices, the way ChatGPT does. Prices show with a `~` and the sources it found.
- **Deep check (only when you tap it):** searches eBay US and Germany, Facebook Marketplace in New York, Los Angeles and Chicago, Google Shopping US and Germany, Amazon and Walmart through SerpApi, about 9 searches per item. It shows where every price came from: each site with its listing and sold counts, how the price was worked out, and the listings with links to the originals. Nothing is deep checked automatically. Before a deep check of more than 3 items, it asks first and shows the cost.

US and European prices are blended into one price in the background. Euro prices are converted to dollars.

### Saved checks

Every check is saved on the server under your account, so your phone and computer show the same list. The side menu (panel icon on a computer, ≡ on a phone) has search, level filters, Pinned / Today / Yesterday / Earlier, and Rename, Pin and Delete (with Undo). A saved check opens as it was, with "Refresh prices" (a new quick check) and a note field ("Bought, paid $4,200").

With no keys set, it runs on sample answers and sample listings so you can try every screen.

## Settings

Type these only into your host's settings or your server's `.env` file, never into a chat or the code. `.env.example` lists them all.

| Setting | What for | Where to get it |
|---|---|---|
| `APP_USER`, `APP_PASSWORD` | Your sign-in. No length rules. | You choose them |
| `SESSION_SECRET` | Keeps you signed in for 30 days across restarts | Any long random text (`openssl rand -hex 32`). Render makes one for you. |
| `APP_USERS` | Extra accounts, invite only: `name:password,name2:password2` | You choose them |
| `OPENAI_API_KEY` | The Brain: quick checks and follow-ups | https://platform.openai.com/api-keys (paid per use) |
| `SERPAPI_KEY` | Deep checks | https://serpapi.com/manage-api-key (free plan: 250 searches a month) |
| `DATA_DIR` | Where saved checks and uploaded files are kept | Default `./data` |

Models: `gpt-6.3-astra` for checks and follow-ups, `gpt-6-luna` for sorting deep-check listings. Change them with `OPENAI_MODEL` and `OPENAI_FAST_MODEL`. `QUICK_EFFORT` (low, medium or high; default medium) sets how hard a quick check searches. While a check runs, the screen lists the Brain's steps as they happen; OpenAI only streams those steps for verified organizations, and Ndoshta quietly falls back to a timed list otherwise (`OPENAI_STREAM=no` skips the first try). Optional: `FB_CITIES` (Facebook cities for the deep check, separated by `;`) and `EUR_USD` (default 1.1).

## Sign-in

Every page and every API call needs a sign-in, except the sign-in page. After 10 wrong passwords from one address, sign-in pauses for 15 minutes. Each account sees only its own checks.

If no `APP_USER` and `APP_PASSWORD` are set, the site is open, which is only meant for trying it on your own computer. Online (on Render, or with `NODE_ENV=production`) it refuses to run open and shows a "locked" message instead.

## Costs and limits

- A quick check is one OpenAI call with web search. OpenAI bills per use: see https://platform.openai.com/usage.
- A deep check costs about 9 SerpApi searches per item: about 27 items a month on the free plan (250 searches). On a paid plan, a search costs about 1.5 to 2.5 cents. The same item within 12 hours reuses the saved result and costs nothing.
- Each account has daily limits (60 checks, 30 deep-checked items), and the whole site stops at 90 SerpApi searches and 200 OpenAI calls a day, so a stolen password or a stuck script can't run up a bill. Change them with `LIMIT_CHECKS`, `LIMIT_DEEP`, `SERP_DAILY_LIMIT` and `OPENAI_DAILY_LIMIT`. Counters reset at midnight UTC.
- SerpApi no longer offers an eBay "sold" filter. Sold counts come from Facebook Marketplace items marked sold and eBay listings that show how many sold; the quick check also reads sold prices across the web.

## Run it on a computer

Needs Node.js 20 or newer (22 recommended).

```
npm install
cp .env.example .env     # then fill in what you have
npm start
```

Open http://localhost:3000.

## Put it online

**Render, to try it (free):** on https://render.com choose New > Blueprint, connect GitHub, and pick this repository. If GitHub shows a 404 or the repository is missing, install Render's GitHub app on your account and give it access to this repository (GitHub > Settings > Applications > Render > Configure). `render.yaml` sets up a free web service and asks you for `APP_USER`, `APP_PASSWORD`, `OPENAI_API_KEY` and `SERPAPI_KEY` (leave the keys empty to try it on sample answers). The free plan sleeps after about 15 minutes without visits, and saved checks are wiped when it restarts or redeploys.

**Your own server (Ubuntu with Apache, at app.ndoshta.com):** step by step in [docs/ubuntu-apache.md](docs/ubuntu-apache.md). The app runs under pm2 behind Apache, next to your WordPress site, and saved checks stay.

## Install on a phone

Open the site in Safari (iPhone) or Chrome (Android), sign in, and choose **Add to Home Screen** (Chrome may offer **Install app**). It opens full screen with the owl icon, and the camera button opens the phone camera.

## Tests

```
npm test
```
