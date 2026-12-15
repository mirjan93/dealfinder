// Reads .env on your own server (Render passes settings directly). Imported first by server.js,
// so every setting is in place before the app loads.
import fs from 'node:fs';
if (fs.existsSync('.env')) process.loadEnvFile('.env');
