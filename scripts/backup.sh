#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/var/backups/pspk}"
ENV_FILE="${ENV_FILE:-.env.production}"
STAMP="$(date +%Y%m%d-%H%M%S)"

COMPOSE_ARGS=(-f docker-compose.prod.yml)
if [[ -f "$ENV_FILE" ]]; then
  COMPOSE_ARGS+=(--env-file "$ENV_FILE")
fi

mkdir -p "$BACKUP_DIR"

TMP_DB_DUMP="$BACKUP_DIR/.db-$STAMP.dump.tmp"
FINAL_DB_DUMP="$BACKUP_DIR/db-$STAMP.dump"
cleanup() {
  rm -f "$TMP_DB_DUMP"
}
trap cleanup EXIT

# Database (format custom, bisa di-restore selektif)
docker compose "${COMPOSE_ARGS[@]}" exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "$TMP_DB_DUMP"

if [[ ! -s "$TMP_DB_DUMP" ]]; then
  echo "❌ Hasil backup database kosong, proses dibatalkan." >&2
  exit 1
fi
mv "$TMP_DB_DUMP" "$FINAL_DB_DUMP"

# File upload
UPLOADS_VOLUME="${UPLOADS_VOLUME:-pspk-platform_uploads}"
docker run --rm -v "${UPLOADS_VOLUME}:/data:ro" -v "$BACKUP_DIR":/backup alpine \
  tar czf "/backup/uploads-$STAMP.tar.gz" -C /data .

# Retensi lokal 14 hari
find "$BACKUP_DIR" -type f \( -name "db-*.dump" -o -name "uploads-*.tar.gz" \) -mtime +14 -delete
