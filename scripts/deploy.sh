#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE="${ENV_FILE:-.env.production}"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "❌ File konfigurasi '$ENV_FILE' tidak ditemukan." >&2
  exit 1
fi

COMPOSE=(docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE")

echo "🔄 [1/4] Memastikan PostgreSQL berjalan & sehat..."
"${COMPOSE[@]}" up -d postgres
for i in $(seq 1 30); do
  if "${COMPOSE[@]}" exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then
    break
  fi
  if [[ "$i" -eq 30 ]]; then
    echo "❌ PostgreSQL tidak kunjung siap setelah 30 percobaan." >&2
    exit 1
  fi
  sleep 2
done

echo "🏗️  [2/4] Membangun image migrate, hris, dan sysmgmt..."
"${COMPOSE[@]}" build migrate hris sysmgmt

echo "🗄️  [3/4] Menjalankan migrasi database & sinkronisasi RBAC/data sistem..."
"${COMPOSE[@]}" run --rm migrate

echo "🚀 [4/4] Memperbarui dan menyalakan kontainer aplikasi..."
"${COMPOSE[@]}" up -d --no-deps hris sysmgmt caddy

echo "🧹 Membersihkan image lama yang tidak terpakai..."
docker image prune -f >/dev/null 2>&1 || true

echo "✅ Deployment selesai! Status layanan:"
"${COMPOSE[@]}" ps
