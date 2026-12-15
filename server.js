// Starts the web server. The app itself is in app.js.
import './env.js';
import { app, aiReady, MODEL, SERP, authOn } from './app.js';

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || undefined; // set HOST=127.0.0.1 on your own server, so only Apache can reach it
app.listen(PORT, HOST, () => console.log(`ndoshta on http://${HOST || 'localhost'}:${PORT} (AI: ${aiReady() ? MODEL : 'sample answers, set OPENAI_API_KEY'}, deep check: ${SERP ? 'SerpApi' : 'sample listings, set SERPAPI_KEY'}, sign-in: ${authOn() ? 'on' : 'OFF, set APP_USER and APP_PASSWORD'})`));
