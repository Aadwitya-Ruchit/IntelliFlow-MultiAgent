# Database migrations and existing SQLite data

The application retains SQLite as its local development default. In development,
startup applies Alembic upgrades automatically. Production startup does not create
or modify tables; deploys must run `python -m alembic upgrade head` from `backend`
before starting the API.

The first migration adopts existing `workflows` and `artifacts` tables when they
already exist. The ownership migration adds nullable `user_id` columns and indexes;
it does not delete or assign existing rows. Existing SQLite data remains in its
original file and legacy rows without an owner are intentionally hidden from
authenticated API queries.

On PostgreSQL, the ownership migration adds nullable `user_id` columns and indexes. The subsequent migration explicitly disables Row Level Security (RLS) on `workflows`, `artifacts`, and `alembic_version` because no RLS policies are configured. Therefore, user-level data isolation is enforced by the trusted backend through verified JWT subjects and ownership filters, not by database-level RLS. Supabase Data API access must remain restricted; never expose the database service credentials to clients.

## Optional SQLite-to-PostgreSQL copy

1. Stop writes to the local SQLite database and make a verified filesystem backup.
2. Configure the PostgreSQL `DATABASE_URL` through the deployment secret manager.
   Percent-encode reserved characters in the password; never put the URL in shell
   history or command-line arguments. The async driver and `ssl=require` are applied
   by the database layer.
3. Run `python -m alembic upgrade head` from `backend` against PostgreSQL.
4. With `DATABASE_URL` still pointing to PostgreSQL, run
   `python -m scripts.copy_sqlite_data --sqlite-path ./intelliflow.db`.
   The helper requires an empty destination for matching IDs and copies workflows
   and artifacts in one transaction. It does not change the SQLite source.
5. Compare source and destination row counts before directing pilot traffic.

Copied legacy rows remain unowned (`user_id IS NULL`) because no authenticated
identity can safely be inferred from SQLite history. Assigning them to users requires
an independently verified ownership mapping; do not mass-assign them to the first
pilot account. The Alembic baseline and ownership migrations intentionally refuse
destructive downgrades. Restore from a verified backup if rollback is required.
