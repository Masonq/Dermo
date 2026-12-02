#!/usr/bin/env bash
# Ulov — idempotent deploy for Ubuntu 24.04. Run from /opt/ulov:  bash tools/deploy.sh
set -euo pipefail
APP=/opt/ulov
DOMAIN=${DOMAIN:-ulov.89-208-113-147.sslip.io}
PORT=${PORT:-8126}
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
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='ulov'" | grep -q 1 || \
  sudo -u postgres psql -c "create user ulov with password 'ulov_$(openssl rand -hex 6)'" >/dev/null
if [ ! -f .env ]; then
  PW=$(openssl rand -hex 16)
  sudo -u postgres psql -c "alter user ulov with password '$PW'" >/dev/null
  cat > .env <<ENV
DATABASE_URL=postgresql+psycopg://ulov:$PW@localhost/ulov
SITE_URL=https://$DOMAIN
ADMIN_TOKEN=$(openssl rand -hex 12)
ENV
  chmod 600 .env
  echo "created .env"
fi
grep -q '^ADMIN_TOKEN=' .env || { echo "ADMIN_TOKEN=$(openssl rand -hex 12)" >> .env; echo "added ADMIN_TOKEN"; }
sudo -u postgres psql -tAc "select 1 from pg_database where datname='ulov'" | grep -q 1 || \
  sudo -u postgres createdb -O ulov ulov

# backend
[ -d .venv ] || python3 -m venv .venv
# packages only when the list changed (saves minutes on every deploy)
REQ=$(sha1sum backend/requirements.txt | cut -c1-12)
if [ "$(cat .venv/.req 2>/dev/null)" != "$REQ" ]; then
  .venv/bin/pip install -q --upgrade pip
  .venv/bin/pip install -q -r backend/requirements.txt && echo "$REQ" > .venv/.req
fi
(cd backend && ../.venv/bin/python -m pytest -q tests) || { echo "TESTS FAILED"; exit 1; }
echo "== database tables"
# leftovers of an interrupted deploy must not hold the tables
pkill -f "from app.db import init_db" 2>/dev/null || true
sudo -u postgres psql -d ulov -tAc "select count(pg_terminate_backend(pid)) from pg_stat_activity where datname='ulov' and pid<>pg_backend_pid() and (state like 'idle in transaction%' or query ilike 'alter table%' or query ilike 'create table%')" | sed 's/^/   freed stuck sessions: /'
INIT='from app.db import init_db; init_db(); from app.scrape import ensure_stores; ensure_stores(); print("db ok")'
RESTART_SCRAPE=0
if ! (cd backend && INIT_TRIES=6 ../.venv/bin/python -c "$INIT"); then
  # an older price collection keeps the tables busy: pause it, update the tables, start it again
  if systemctl is-active --quiet ulov-scrape.service; then
    echo "   pausing the running price collection to update tables"
    systemctl stop ulov-scrape.service
    RESTART_SCRAPE=1
  fi
  (cd backend && ../.venv/bin/python -c "$INIT")
fi
# items without a category: re-check against the current rules (perfume, home etc. leave the feed)
(cd backend && timeout 120 ../.venv/bin/python -m app.recat) || echo "   recat skipped"

# frontend (hashed file names + html never cached = no manual cache clearing after deploys)
echo "== site build: installing packages and building (1-4 min, no output while it works)"
LOCK=$(sha1sum frontend/package-lock.json | cut -c1-12)
if [ ! -d frontend/node_modules ] || [ "$(cat frontend/node_modules/.lock 2>/dev/null)" != "$LOCK" ]; then
  (cd frontend && npm ci --no-audit --no-fund) && echo "$LOCK" > frontend/node_modules/.lock
fi
(cd frontend && npm run build)

# services
echo "== services and https"
sed "s/__PORT__/$PORT/g" deploy/ulov-api.service > /etc/systemd/system/ulov-api.service
cp deploy/ulov-scrape.service deploy/ulov-scrape.timer deploy/ulov-autodeploy.service deploy/ulov-autodeploy.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now ulov-scrape.timer ulov-autodeploy.timer >/dev/null
systemctl enable ulov-api >/dev/null
systemctl restart ulov-api

# nginx + https
sed "s/__DOMAIN__/$DOMAIN/g; s/__PORT__/$PORT/g" deploy/nginx.conf > /etc/nginx/sites-available/ulov
ln -sf /etc/nginx/sites-available/ulov /etc/nginx/sites-enabled/ulov
nginx -t && systemctl reload nginx
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  certbot --nginx -d "$DOMAIN" -n --agree-tos --register-unsafely-without-email --redirect || echo "certbot failed"
else
  certbot install --nginx -d "$DOMAIN" --cert-name "$DOMAIN" -n --redirect >/dev/null 2>&1 || true
fi
nginx -t && systemctl reload nginx

# first price collection runs in the background (takes 1–2 hours, the site fills up as it goes)
if [ ! -f reports/scrape-full.json ] || [ "$RESTART_SCRAPE" = 1 ]; then systemctl start --no-block ulov-scrape.service; echo "price collection started"; fi

# a running collection keeps old collector code in memory: restart it when that code changed
CODE=$(cat backend/app/scrape.py backend/app/normalize.py backend/app/trends.py backend/app/scrapers/*.py | sha1sum | cut -c1-12)
if [ "$(cat reports/.collector 2>/dev/null)" != "$CODE" ]; then
  if systemctl is-active --quiet ulov-scrape.service; then systemctl restart --no-block ulov-scrape.service; echo "price collection restarted with the new code"; fi
  echo "$CODE" > reports/.collector
fi

sleep 2
echo "api: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/api/meta)  site: $(curl -s -o /dev/null -w '%{http_code}' https://$DOMAIN/)"
systemctl --no-pager --lines=0 status ulov-api | grep -E 'Active|●' || true
echo "== done: https://$DOMAIN"
echo "== admin: https://$DOMAIN/admin   lozinka: $(grep '^ADMIN_TOKEN=' .env | cut -d= -f2)"
bash tools/push-report.sh
