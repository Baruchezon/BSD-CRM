# BSD recovery runner

Run this checkout on a private Linux runner with Python 3.12 or newer, Git, age,
rclone, PostgreSQL client tools and the Supabase CLI. The CLI needs Docker for
its database dump container. Use a single runner and serialize jobs. Schedule
creation daily at midnight and verification Sunday at 01:00 in Asia/Jerusalem.
Alert on nonzero exit or a missing dated archive. Avoid running a schema
migration during export.

## Configure in the runner secret store

| Setting | Purpose |
| --- | --- |
| BSD_BACKUP_DB_URL | BSD production direct or session pooler PostgreSQL URL |
| BSD_STORAGE_SOURCE | rclone S3 remote rooted at the BSD Supabase Storage project |
| BSD_DRIVE_DOCUMENTS_SOURCE | rclone Drive read source for the approved business document folder |
| BSD_RECOVERY_DESTINATION | rclone Drive remote rooted at the private recovery archive folder |
| BSD_RECOVERY_SETTINGS_FILE | A reviewed inventory of project settings, deployed function revisions, external services, and secret locations |
| BSD_RECOVERY_AGE_RECIPIENT | Public age encryption recipient used by the creation runner |
| BSD_RECOVERY_AGE_IDENTITY_FILE | Private age identity, available only to the verification and recovery runner |
| BSD_ISOLATED_DB_URL | Fresh local Supabase PostgreSQL endpoint for a disposable exercise |

Provide the rclone configuration through the runner's secret store and grant
Drive access only to the folders covered by the plan. Configure the destination
to the existing `חבילות שחזור` folder. Keep a recovery key copy in the company
vault, independent of the Drive folder. Never place secret values in this
repository, the settings inventory, or scheduled job output.

## First run

1. Run `bash scripts/bsd-recovery.sh create`. This uploads a dated encrypted
   archive and downloads it again to compare encrypted bytes. Storage objects
   must match a stable source inventory. Keep older dates as independent files.
2. On the isolated runner, run
   `bash scripts/bsd-recovery.sh verify BSD_YYYY-MM-DD.tar.gz.age` using the
   actual date. This downloads, decrypts and checks the selected archive.
3. Start a fresh local Supabase instance in a separate directory. Run the same
   command with `restore-local` to import roles, schema and data in a transaction.
   Compare the resulting counts to the source counts for the selected backup.
4. Restore Storage files and bucket settings in the isolated project. Apply the
   authentication, extension, encryption and integration settings from the
   inventory and deploy the matching code and Edge Functions. Keep external
   outbound activity disabled. Run the business checks in the Drive recovery guide.
5. Record the selected archive timestamp, check completion time, any failures and
   elapsed time. Publish a passing indicator only after the isolated application
   and file checks succeed. The script currently leaves that status write and the
   isolated service provisioning to the deployment integration.
