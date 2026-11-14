#!/bin/sh
# Entrypoint of the Umami service on Railway. Same steps as Umami's scripts/start-docker.sh,
# plus a Postgres wait, retried migrations and the admin password step:
#
# 1. Wait until Postgres answers (it may still be starting on the first deploy).
# 2. Check the database and apply migrations (Umami's scripts/check-db.js), retried.
# 3. Update the tracker script (Umami's scripts/update-tracker.js).
# 4. Replace the seeded admin/umami password before the server listens.
# 5. exec the Next.js server.
set -eu

cd /app
export PATH="/app/node_modules/.bin:${PATH}"

log() { printf '[railway-umami] %s\n' "$*"; }

case "${PORT:-}" in
  '' | *[!0-9]*) log "WARNING: PORT='${PORT:-}' is not a number; using 3000"; PORT=3000 ;;
esac
if [ "${#PORT}" -gt 5 ] || [ "${PORT}" -lt 1 ] || [ "${PORT}" -gt 65535 ]; then
  log "WARNING: PORT=${PORT} is out of range; using 3000"
  PORT=3000
fi
export PORT

node scripts/railway-admin.mjs wait-db || log "WARNING: the database wait failed; continuing"

attempt=1
until node scripts/check-db.js; do
  if [ "${attempt}" -ge 5 ]; then
    log "ERROR: the database check or migration failed ${attempt} times"
    exit 1
  fi
  log "database check failed (attempt ${attempt}); retrying in 10 s"
  attempt=$((attempt + 1))
  sleep 10
done

node scripts/update-tracker.js

# Fail closed: if the admin password cannot be checked, the server does not start.
node scripts/railway-admin.mjs admin
unset UMAMI_ADMIN_PASSWORD

# Railway runs containers with Podman, which sets HOSTNAME to the container name; Next's
# standalone server binds to $HOSTNAME, so bind all IPv4 interfaces like Umami's own script.
export HOSTNAME=0.0.0.0
log "starting Umami on port ${PORT}"
exec node server.js
