#!/usr/bin/env bash
# Deploys the Discord bot, putting dist/bot.js and dist/config.js straight into
# $DEPLOY_DIR/bot, where the server runs `node bot.js`
#
# Reads DEPLOY_HOST, DEPLOY_DIR and DEPLOY_BOT_SERVICE from the environment or scripts/deploy.env
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -f scripts/deploy.env ]]; then
  # shellcheck disable=SC1091
  source scripts/deploy.env
fi
: "${DEPLOY_HOST:?Set DEPLOY_HOST (e.g. in scripts/deploy.env)}"
DEPLOY_DIR="${DEPLOY_DIR:-/opt/rhythm-typer}"
DEPLOY_BOT_SERVICE="${DEPLOY_BOT_SERVICE:-rhythm-typer-bot}"

npm --prefix discord-bot ci --no-audit --no-fund
npm --prefix discord-bot run typecheck
npm --prefix discord-bot run build

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp discord-bot/dist/bot.js discord-bot/dist/config.js discord-bot/package.json discord-bot/package-lock.json "$stage/"

# No --delete, because the server keeps its own .env files and node_modules in that folder
rsync -az --exclude node_modules --exclude '.env*' "$stage/" "$DEPLOY_HOST:$DEPLOY_DIR/bot/"
# node_modules is left out above, so install dependencies from the shipped lockfile
# before restarting, which does nothing if nothing changed
ssh "$DEPLOY_HOST" "cd '$DEPLOY_DIR/bot' && npm install --omit=dev --no-audit --no-fund && systemctl restart '$DEPLOY_BOT_SERVICE' && systemctl is-active '$DEPLOY_BOT_SERVICE'"
