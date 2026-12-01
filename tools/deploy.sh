#!/usr/bin/env bash
# Dermo — idempotent deploy for Ubuntu 24.04. Run from /opt/dermo:  bash tools/deploy.sh
set -euo pipefail
APP=/opt/dermo
DOMAIN=${DOMAIN:-dermo.89-208-113-147.sslip.io}
PORT=${PORT:-8114}
cd "$APP"
mkdir -p reports
LOG=reports/deploy.log
exec > >(tee "$LOG") 2>&1
echo "== deploy $(date -Is) @ $(git rev-parse --short HEAD)"

need() { dpkg -s "$1" >/dev/null 2>&1 || PKGS="${PKGS:-} $1"; }
for p in python3-venv python3-dev postgresql nginx certbot python3-certbot-nginx build-essential; do need "$p"; done
if [ -n "${PKGS:-}" ]; then apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq $PKGS; fi
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y -qq nodejs
fi

# database
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='dermo'" | grep -q 1 || \
  sudo -u postgres psql -c "create user dermo with password 'dermo_$(openssl rand -hex 6)'" >/dev/null
if [ ! -f .env ]; then
  PW=$(openssl rand -hex 16)
  sudo -u postgres psql -c "alter user dermo with password '$PW'" >/dev/null
  cat > .env <<ENV
DATABASE_URL=postgresql+psycopg://dermo:$PW@localhost/dermo
SITE_URL=https://$DOMAIN
BOT_TOKEN=${BOT_TOKEN:-}
BOT_USERNAME=${BOT_USERNAME:-}
ADMIN_TOKEN=$(openssl rand -hex 12)
ENV
  chmod 600 .env
  echo "created .env"
fi
sudo -u postgres psql -tAc "select 1 from pg_database where datname='dermo'" | grep -q 1 || \
  sudo -u postgres createdb -O dermo dermo

# backend
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r backend/requirements.txt
(cd backend && ../.venv/bin/python -m pytest -q tests) || { echo "TESTS FAILED"; exit 1; }
(cd backend && ../.venv/bin/python -c "from app.db import init_db; init_db(); from app.scrape import ensure_stores; ensure_stores(); print('db ok')")

# frontend (hashed file names + html never cached = no manual cache clearing after deploys)
(cd frontend && npm ci --no-audit --no-fund --loglevel=error && npm run build)

# services
sed "s/__PORT__/$PORT/g" deploy/dermo-api.service > /etc/systemd/system/dermo-api.service
cp deploy/dermo-bot.service deploy/dermo-scrape.service deploy/dermo-scrape.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now dermo-scrape.timer >/dev/null
systemctl enable dermo-api dermo-bot >/dev/null
systemctl restart dermo-api dermo-bot

# nginx + https
sed "s/__DOMAIN__/$DOMAIN/g; s/__PORT__/$PORT/g" deploy/nginx.conf > /etc/nginx/sites-available/dermo
ln -sf /etc/nginx/sites-available/dermo /etc/nginx/sites-enabled/dermo
nginx -t && systemctl reload nginx
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  certbot --nginx -d "$DOMAIN" -n --agree-tos --register-unsafely-without-email --redirect || echo "certbot failed"
else
  certbot install --nginx -d "$DOMAIN" --cert-name "$DOMAIN" -n --redirect >/dev/null 2>&1 || true
fi
nginx -t && systemctl reload nginx

# first price collection runs in the background (takes 1–2 hours, the site fills up as it goes)
if [ ! -f reports/scrape-full.json ]; then systemctl start --no-block dermo-scrape.service; echo "first price collection started"; fi

sleep 2
echo "api: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/api/meta)  site: $(curl -s -o /dev/null -w '%{http_code}' https://$DOMAIN/)"
systemctl --no-pager --lines=0 status dermo-api dermo-bot | grep -E 'Active|●' || true
echo "== done: https://$DOMAIN   (admin: https://$DOMAIN/admin, token: grep ADMIN_TOKEN /opt/dermo/.env)"
bash tools/push-report.sh
