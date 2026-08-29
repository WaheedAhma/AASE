#!/usr/bin/env bash
# Logical Postgres backup for the managed-container MVP. Restore with:
#   gunzip -c backup.sql.gz | psql "$DATABASE_URL_PSQL"
set -euo pipefail
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT=${1:-"./backups/aase-${STAMP}.sql.gz"}
mkdir -p "$(dirname "$OUT")"
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-aase}" "${POSTGRES_DB:-aase}" | gzip > "$OUT"
echo "wrote $OUT"
