#!/usr/bin/env bash
set -euo pipefail
umask 077

mode=${1:-}
case "$mode" in
  create|verify|restore-local) ;;
  *) printf 'Usage: bash scripts/bsd-recovery.sh create|verify|restore-local [archive.age]\n' >&2; exit 2 ;;
esac

: "${BSD_RECOVERY_DESTINATION:?Set the dedicated Google Drive rclone destination}"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
payload="$work/payload"
mkdir "$payload"
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(git -C "$script_dir" rev-parse --show-toplevel)

capture_counts() {
  psql -X -qAt -v ON_ERROR_STOP=1 -c "
    select json_build_object(
      'leads', (select count(*) from public.leads),
      'businesses', (select count(*) from public.businesses),
      'auth_users', (select count(*) from auth.users),
      'storage_objects', (select count(*) from storage.objects)
    )" > "$1"
}

if [[ "$mode" == create ]]; then
  : "${BSD_BACKUP_DB_URL:?Set the production direct or session connection securely}"
  : "${BSD_STORAGE_SOURCE:?Set the dedicated production Storage rclone remote}"
  : "${BSD_DRIVE_DOCUMENTS_SOURCE:?Set the business documents rclone source}"
  : "${BSD_RECOVERY_SETTINGS_FILE:?Set the versioned recovery inventory file}"
  : "${BSD_RECOVERY_AGE_RECIPIENT:?Set the public age recipient}"
  test -s "$BSD_RECOVERY_SETTINGS_FILE"
  for program in psql supabase rclone age python3 git; do command -v "$program" >/dev/null; done

  capture_storage_inventory() {
    PGDATABASE="$BSD_BACKUP_DB_URL" PGOPTIONS='-c default_transaction_read_only=on' \
      psql -X -qAt -v ON_ERROR_STOP=1 -c "
        select json_build_object(
          'buckets', coalesce((select json_agg(id order by id) from storage.buckets), '[]'::json),
          'objects', coalesce((select json_agg(json_build_object(
            'bucket', bucket_id, 'name', name, 'size', metadata->>'size',
            'version', version, 'updated_at', updated_at
          ) order by bucket_id, name) from storage.objects), '[]'::json)
        )" > "$1"
  }

  day=$(TZ=Asia/Jerusalem date +%F)
  archive="BSD_${day}.tar.gz.age"
  capture_storage_inventory "$payload/storage-inventory.json"
  PGDATABASE="$BSD_BACKUP_DB_URL" PGOPTIONS='-c default_transaction_read_only=on' \
    capture_counts "$payload/record-counts.json"
  mkdir "$payload/database" "$payload/storage" "$payload/business-documents"
  cp -- "$BSD_RECOVERY_SETTINGS_FILE" "$payload/recovery-settings.txt"
  cp -- "$script_dir/bsd-recovery.sh" "$script_dir/bsd-recovery-integrity.py" "$payload/"
  dump() {
    if ! supabase db dump --db-url "$BSD_BACKUP_DB_URL" "$@" > "$work/dump.log" 2>&1; then
      printf 'Database export failed. Check the connection and tool versions in a private session.\n' >&2
      exit 1
    fi
  }
  dump --role-only -f "$payload/database/roles.sql"
  dump -f "$payload/database/schema.sql"
  dump --data-only --use-copy -x storage.buckets_vectors -x storage.vector_indexes -f "$payload/database/data.sql"
  for part in roles schema data; do test -s "$payload/database/$part.sql"; done
  while IFS= read -r bucket; do
    [[ "$bucket" =~ ^[A-Za-z0-9._-]+$ && "$bucket" != "." && "$bucket" != ".." ]]
    mkdir "$payload/storage/$bucket"
    rclone copy "${BSD_STORAGE_SOURCE%/}/$bucket" "$payload/storage/$bucket" \
      > "$work/storage-copy.log" 2>&1 || { printf 'Storage copy failed.\n' >&2; exit 1; }
  done < <(python3 "$script_dir/bsd-recovery-integrity.py" buckets "$payload")
  rclone copy "$BSD_DRIVE_DOCUMENTS_SOURCE" "$payload/business-documents" \
    --exclude '/BSD גיבוי/**' --exclude '/חבילות שחזור/**' \
    > "$work/drive-copy.log" 2>&1 || { printf 'Business document copy failed.\n' >&2; exit 1; }
  capture_storage_inventory "$work/storage-after.json"
  cmp "$payload/storage-inventory.json" "$work/storage-after.json"
  PGDATABASE="$BSD_BACKUP_DB_URL" PGOPTIONS='-c default_transaction_read_only=on' \
    capture_counts "$work/record-counts-after.json"
  cmp "$payload/record-counts.json" "$work/record-counts-after.json"
  git -C "$repo_dir" bundle create "$payload/bsd-crm.bundle" HEAD
  git -C "$repo_dir" rev-parse HEAD > "$payload/code-revision.txt"
  TZ=Asia/Jerusalem date --iso-8601=seconds > "$payload/captured-at.txt"
  python3 "$script_dir/bsd-recovery-integrity.py" seal "$payload"

  tar -C "$payload" -czf - . | age -r "$BSD_RECOVERY_AGE_RECIPIENT" -o "$work/$archive"
  destination="${BSD_RECOVERY_DESTINATION%/}/$archive"
  if rclone copyto "$destination" "$work/existing.age" >/dev/null 2>&1; then
    previous=existing
  else
    previous=missing
  fi
  if [[ "$previous" == existing ]]; then
    printf 'A dated archive already exists. Run verify against it before retrying creation.\n' >&2
    exit 1
  fi
  rclone copyto --immutable "$work/$archive" "$destination"
  rclone copyto "$destination" "$work/roundtrip.age"
  cmp "$work/$archive" "$work/roundtrip.age"
  printf 'Archive uploaded and encrypted bytes verified: %s\n' "$archive"
  exit 0
fi

: "${BSD_RECOVERY_AGE_IDENTITY_FILE:?Set the path to the private recovery identity}"
archive=${2:?Specify the dated archive filename}
[[ "$archive" =~ ^BSD_[0-9]{4}-[0-9]{2}-[0-9]{2}\.tar\.gz\.age$ ]]
rclone copyto "${BSD_RECOVERY_DESTINATION%/}/$archive" "$work/archive.age"
age -d -i "$BSD_RECOVERY_AGE_IDENTITY_FILE" "$work/archive.age" > "$work/archive.tar.gz"
python3 "$script_dir/bsd-recovery-integrity.py" extract "$payload" "$work/archive.tar.gz"
python3 "$script_dir/bsd-recovery-integrity.py" verify "$payload"
git -C "$repo_dir" bundle verify "$payload/bsd-crm.bundle"
printf 'Archive integrity verified: %s\n' "$archive"

if [[ "$mode" == restore-local ]]; then
  : "${BSD_ISOLATED_DB_URL:?Set a fresh local Supabase test database URL}"
  python3 "$script_dir/bsd-recovery-integrity.py" local-url "$payload" "$BSD_ISOLATED_DB_URL"
  export PGDATABASE="$BSD_ISOLATED_DB_URL"
  [[ "$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select count(*) from pg_tables where schemaname = 'public'")" == 0 ]]
  [[ "$(psql -X -qAt -v ON_ERROR_STOP=1 -c 'select count(*) from auth.users')" == 0 ]]
  if ! psql -X --single-transaction -v ON_ERROR_STOP=1 \
    -f "$payload/database/roles.sql" -f "$payload/database/schema.sql" \
    -c 'set session_replication_role = replica' -f "$payload/database/data.sql" \
    > "$work/restore.log" 2>&1; then
    printf 'Local database restore failed. Review details only in a private session.\n' >&2
    exit 1
  fi
  capture_counts "$work/restored-counts.json"
  cmp "$payload/record-counts.json" "$work/restored-counts.json"
  printf 'Database restored locally. Application, Auth and Storage smoke checks remain separate.\n'
fi
