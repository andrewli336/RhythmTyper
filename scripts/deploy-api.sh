#!/usr/bin/env bash
# Deploys the API, shipping functions/ and shared/ together because the backend
# requires ../../../shared/ at runtime
#
# Reads DEPLOY_HOST, DEPLOY_DIR and DEPLOY_SERVICE from the environment or scripts/deploy.env
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -f scripts/deploy.env ]]; then
  # shellcheck disable=SC1091
  source scripts/deploy.env
fi
: "${DEPLOY_HOST:?Set DEPLOY_HOST (e.g. in scripts/deploy.env)}"
DEPLOY_DIR="${DEPLOY_DIR:-/opt/rhythm-typer}"
DEPLOY_SERVICE="${DEPLOY_SERVICE:-rhythm-typer}"

# Built from this commit so the server's judge matches the client that ships with it
node scripts/build-headless-replay.ts
node scripts/build-api.ts

# The server won't start without these, so check before shipping, not at restart
ssh "$DEPLOY_HOST" "DEPLOY_SERVICE='$DEPLOY_SERVICE' bash -s" <<'CHECK'
files=$(systemctl cat "$DEPLOY_SERVICE" | sed -n 's/^EnvironmentFile=-\{0,1\}//p')
has() { grep -qs "^$1=." $files; }
required="SITE_URL CDN_BASE_URL PAGES_ORIGIN GOOGLE_CLOUD_PROJECT"
has R2_ACCOUNT_ID && required="$required R2_BUCKET"
missing=""
for name in $required; do has "$name" || missing="$missing $name"; done
if [ -n "$missing" ]; then
  echo "Not deploying: $DEPLOY_SERVICE's environment files lack:$missing" >&2
  exit 1
fi
CHECK

rsync -az --delete .deploy/shared/ "$DEPLOY_HOST:$DEPLOY_DIR/shared/"
rsync -az --delete --exclude node_modules --exclude .env --exclude /.local-storage/ .deploy/app/ "$DEPLOY_HOST:$DEPLOY_DIR/app/"
# node_modules is left out above, so install dependencies from the shipped lockfile
# before restarting, which does nothing if nothing changed
ssh "$DEPLOY_HOST" "cd '$DEPLOY_DIR/app' && npm install --omit=dev --no-audit --no-fund && systemctl restart '$DEPLOY_SERVICE' && systemctl is-active '$DEPLOY_SERVICE'"
