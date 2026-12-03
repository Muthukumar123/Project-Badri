#!/usr/bin/env bash
# One-time setup of the PRIVATE app on Azure (separate from Badri-Public, which stays the marketing site).
# Run in Azure Cloud Shell or after `az login`. Nothing here is secret; the session secret is generated on the spot.
set -euo pipefail
RG=${RG:-badritradersPOC}; APP=${APP:-badri-tradeflow-app}; PLAN=${PLAN:-badri-app-plan}; LOC=${LOC:-southindia}
az appservice plan create -g "$RG" -n "$PLAN" --is-linux --sku B1 -l "$LOC"      # B1 is the smallest tier with Always On; Free sleeps and has no persistent disk guarantee
az webapp create -g "$RG" -p "$PLAN" -n "$APP" --runtime "NODE:22-lts"
az webapp config set -g "$RG" -n "$APP" --always-on true --http20-enabled true --min-tls-version 1.2 --ftps-state Disabled --startup-file "node dist/server.js"
az webapp update -g "$RG" -n "$APP" --https-only true
az webapp config appsettings set -g "$RG" -n "$APP" --settings NODE_ENV=production DATA_DIR=/home/data PORT=8080 WEBSITES_PORT=8080 \
  SESSION_SECRET="$(openssl rand -base64 48)" SCM_DO_BUILD_DURING_DEPLOYMENT=false >/dev/null
echo "App created: https://$APP.azurewebsites.net"
echo "Next: create a service principal for GitHub, add AZURE_CREDENTIALS secret and AZURE_APP_NAME variable, push to main."
echo "Then create the first business:  az webapp ssh -g $RG -n $APP   ->   node dist/provision.js \"Badri Traders\" 9XXXXXXXXX \"Owner name\" <6+ digit PIN> Dharmapuri"
