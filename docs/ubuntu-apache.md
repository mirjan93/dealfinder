# Ndoshta on your own Ubuntu server (Apache + pm2)

This puts Ndoshta at **https://app.ndoshta.com** on the server that already runs your WordPress site. WordPress stays as it is. Apache keeps serving ndoshta.com and passes app.ndoshta.com to Ndoshta, which runs in the background under pm2.

Run the commands as a user with `sudo`. Lines starting with `#` are notes.

## 1. Point the address at the server

At your domain's DNS, add an **A record**: name `app`, value = your server's IP address (the same IP as ndoshta.com). It can take a few minutes to work.

## 2. Install Node.js 22 and pm2

```
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
sudo npm install -g pm2
node -v    # should print v22...
```

## 3. Get the code

```
sudo mkdir -p /opt/ndoshta && sudo chown $USER /opt/ndoshta
git clone https://github.com/mirjan93/dealfinder.git /opt/ndoshta
cd /opt/ndoshta
npm ci --omit=dev
```

The repository is private, so git asks you to sign in. Use your GitHub username and a personal access token (GitHub > Settings > Developer settings > Fine-grained tokens, read access to this repository) as the password.

## 4. Settings

```
cp .env.example .env
nano .env
```

Fill in `APP_USER`, `APP_PASSWORD`, `SESSION_SECRET` (make one with `openssl rand -hex 32`), `OPENAI_API_KEY` and `SERPAPI_KEY`. Also set:

```
HOST=127.0.0.1
PORT=3000
DATA_DIR=/var/lib/ndoshta
```

Then keep the file private and make the data folder:

```
chmod 600 .env
sudo mkdir -p /var/lib/ndoshta && sudo chown $USER /var/lib/ndoshta
```

If something else already uses port 3000, pick another `PORT` and use the same number in step 6.

## 5. Start it with pm2

```
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup     # prints one sudo command: copy and run it, so Ndoshta starts after a reboot
curl http://127.0.0.1:3000/healthz    # should print ok
```

## 6. Apache

```
sudo a2enmod proxy proxy_http headers ssl
sudo nano /etc/apache2/sites-available/app.ndoshta.com.conf
```

Paste:

```
<VirtualHost *:80>
    ServerName app.ndoshta.com

    ProxyPreserveHost On
    ProxyRequests Off
    ProxyTimeout 300
    ProxyPass        / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/

    ErrorLog ${APACHE_LOG_DIR}/ndoshta-error.log
    CustomLog ${APACHE_LOG_DIR}/ndoshta-access.log combined
</VirtualHost>
```

Turn it on and check:

```
sudo a2ensite app.ndoshta.com
sudo apache2ctl configtest     # should say Syntax OK
sudo systemctl reload apache2
```

## 7. HTTPS (free certificate)

```
sudo apt-get install -y certbot python3-certbot-apache
sudo certbot --apache -d app.ndoshta.com
```

Certbot makes an HTTPS copy of the site (`app.ndoshta.com-le-ssl.conf`) and renews the certificate by itself. Open that file and add this line inside the `<VirtualHost *:443>` block, so Ndoshta knows the visit is secure and keeps your sign-in cookie secure:

```
    RequestHeader set X-Forwarded-Proto "https"
```

Then `sudo systemctl reload apache2` and open https://app.ndoshta.com.

## Updating

```
cd /opt/ndoshta
git pull
npm ci --omit=dev
pm2 restart ndoshta
```

Saved checks are in `DATA_DIR` and stay through updates.

## Backups

Everything you saved is in `/var/lib/ndoshta` (one folder per account: checks as small JSON files, plus the photos and files you sent). Copy that folder to back it up, for example every night:

```
sudo crontab -e
# add this line:
30 3 * * * tar -czf /root/ndoshta-backup-$(date +\%a).tgz -C /var/lib ndoshta
```

That keeps the last 7 days.

## When something is wrong

- `pm2 logs ndoshta` shows what the app says.
- `pm2 status` shows if it is running.
- A page saying "Ndoshta is locked" means `APP_USER` or `APP_PASSWORD` is missing in `.env`. Fix it, then `pm2 restart ndoshta`.
- "502 Bad Gateway" from Apache means the app is not running or the port in Apache differs from `PORT` in `.env`.
