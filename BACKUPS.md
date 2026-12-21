# Database backup and recovery

TrendPulse stores accounts, workspaces, watchlists, research briefs and YouTube history in PostgreSQL. The [backup workflow](.github/workflows/database-backup.yml) requests a checkpoint at 00:32, 06:32, 12:32 and 18:32 UTC. GitHub can delay or skip scheduled jobs. Use **Actions → Database backup and recovery check → Run workflow** on `main` to retry. A repeat in the same six-hour slot verifies the existing backup.

## What a checkpoint covers

The app reads managed Django tables, relationship tables and the migration history in one PostgreSQL snapshot. It excludes active login sessions. It stores an encrypted archive in `trendpulse_vault`, reads it back, restores every table into temporary PostgreSQL tables and compares the contents. A failed verification rolls back the new checkpoint and preserves the old ones.

The database keeps eight recent checkpoints when space permits, then one per UTC day for up to seven days. The total encrypted storage budget is 96 MiB. The process rejects snapshots above 96 MiB raw or 16 MiB compressed. Monitor the database quota and job results as the dataset grows.

The in-database key is derived from `TRENDPULSE_BACKUP_KEY` if configured, otherwise from Django’s stable `SECRET_KEY`. Preserve the original secret before rotating it. A different key cannot read older checkpoints. Never commit these keys.

## Independent copy

A separate private GitHub Actions workflow requests an archive daily at 01:47 UTC and retains encrypted artifacts for 14 days. Both workflows use short-lived GitHub identity tokens. The public workflow receives only a status. The export route accepts the pinned private workflow and encrypts the data to a fixed age recipient inside the service. The recovery identity stays offline. The independent copy does not require the original Django secret to decrypt.

Store the age identity in a separate secure location. Losing it makes independent archives unreadable. Treat backups as sensitive even after encryption. Check the **Daily encrypted archive** run in the private repository regularly. When cloning this project for another deployment, configure your own repository IDs, workflow identities, service URL and age recipient before enabling backup jobs.

## When recovery runs

If a required table disappears, or users, workspaces, watchlist entries or briefs fall to zero from a positive count, the next checkpoint stages the previous data in a new restricted `trendpulse_recovery_<slot>` schema. A drop of more than half from a baseline of at least ten records also triggers review. Retention pauses and the workflow reports a failure for operator attention. Nothing is copied into active tables automatically.

A staged copy contains the data and primary keys for review. Application migrations provide foreign keys, indexes, sequences and other schema objects for a running database. A PostgreSQL outage prevents in-database recovery until connectivity returns. Use the independent archive if the database is lost. Code rollback does not undo database writes.

## Recovery procedure

Run the commands from a trusted checkout with the matching dependencies and a private PostgreSQL connection. Use an isolated recovery database when working from an independent archive. All staging commands refuse to replace an existing recovery schema.

1. Review job history and identify the last good checkpoint before the incident. List in-database checkpoints with `python manage.py db_recovery list`.
2. Check the selected slot with `python manage.py db_recovery verify --slot SLOT`. Stage it using `python manage.py db_recovery stage --slot SLOT`. If automatic recovery already staged it, inspect the existing schema.
3. For independent recovery, download the encrypted artifact from the private workflow and extract the outer GitHub ZIP. Keep the inner `.age` file encrypted.

```sh
python manage.py db_recovery verify --archive trendpulse.age --identity /secure/path/trendpulse.agekey
python manage.py db_recovery stage --archive trendpulse.age --identity /secure/path/trendpulse.agekey
```

4. Inspect counts, account ownership, relationships, intentional deletions and writes made since the snapshot. Reconcile only verified missing data into an isolated database created from the matching migrations. Validate the restored app and back up the current database before any production cutover. Retire staging copies securely after review.
5. If the loss was legitimate, use `python manage.py db_recovery backup --accept-loss-for SLOT` in the next slot after reviewing the exact checkpoint. This exception is available only to an operator using the management command.

The six-hour and daily intervals are targets. Changes since the last good copy may be unrecoverable. These are logical application data snapshots. They exclude PostgreSQL roles, provider settings, credentials used to connect to the service, external files and browser-only uploads or chats.
