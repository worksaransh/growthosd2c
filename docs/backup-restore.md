# Backups and how to restore one

Everything in this app (orders, ads, parcels, payments, costs, the team, every brand) lives in one Postgres database on this computer. This page says how it is backed up, how to know the backups work, and, step by step, how to get the data back.

## What happens by itself

- While the app is running, its background worker looks every 15 minutes whether a backup is due. The first one is made about two minutes after the app starts if there is none. After that one is made every **24 hours**.
- A backup is made in four steps, and **it only counts if all four work**:
  1. The database is frozen at one moment (a consistent snapshot) and every table's rows are counted.
  2. `pg_dump` writes that snapshot to a file (`auto-2026-11-14-1030.dump`, compressed).
  3. The file is **restored into a scratch database** and every table is counted again. The counts must match exactly, table by table.
  4. The scratch database is deleted, a small result file is written beside the copy, and old copies beyond the retention settings are removed.
- A copy that doesn't restore exactly is reported as failed on **Settings, Backups** and is never counted as a backup (and is never removed to make room).
- After a failed attempt the app waits an hour before trying again.
- Where the files are: `uploads/backups/auto/` inside the project folder (private; not in git). The copies the launcher makes before each update (`d2c_growth-before-updates-....sql`) are in `uploads/backups/` and are **never removed** by this.

## What is kept (retention)

By default: the newest copy of each of the last **7 days**, **4 weeks** and **6 months** that have one. Everything older, made by this feature, is removed with its result file. The newest copy is always kept.

To change it, add any of these to the `.env` file in the project folder and restart the app (`npm run app:stop -- --keep-db`, then `npm run app`):

| Setting | Meaning | Default |
|---|---|---|
| `D2C_BACKUP_EVERY_HOURS` | hours between backups | 24 |
| `D2C_BACKUP_KEEP_DAILY` | days to keep one copy of | 7 |
| `D2C_BACKUP_KEEP_WEEKLY` | weeks to keep one copy of | 4 |
| `D2C_BACKUP_KEEP_MONTHLY` | months to keep one copy of | 6 |
| `D2C_BACKUP` | set to `off` to turn automatic backups off | on |

## Checking it works

- **Settings, Backups** (Owners only) shows the last verified backup, how old it is, every copy kept and whether each was proven to restore, and the last failed attempt if there was one. **Back up now** makes and checks one straight away (up to a minute).
- From a terminal in the project folder: `npm run backup:list` lists the copies; `npm run backup` makes one now.
- The checks run on the real database, and the restore is also tested in the project's own tests (`lib/backup/backup.db.test.ts`).

## Put a copy somewhere that isn't this computer

The copies sit on the same disk as the database. If the disk or the computer is lost, they are lost with it. **Now and then (weekly is enough), copy the folder `uploads/backups` to a USB drive or a cloud folder (OneDrive, Google Drive).** The app does not send anything off the computer itself.

## Restoring, step by step

Choose the situation.

### A. "I want to look at an old copy" (safe; the live data is not touched)

1. Open a Terminal in the project folder (in the Claude app: the Terminal panel, or Windows Terminal opened in `D:\D2C Growth`).
2. List the copies: `npm run backup:list`. Note the file name of the one you want, or use `latest`.
3. Restore it into a **new** database (it never writes over an existing one):

   ```
   npm run backup:restore -- latest --into d2c_growth_restored
   ```

   It prints the number of tables and rows restored. If the name is already taken, choose another.
4. To look at it in the app, change the database name at the end of `DATABASE_URL` in `.env` from `d2c_growth` to `d2c_growth_restored`, then `npm run app:stop -- --keep-db` and `npm run app`. Change it back (and restart the app) when you are done.

### B. "My data is damaged or lost; put a good copy in place of the live database"

1. Stop the app, but keep the database running: `npm run app:stop -- --keep-db`. (The swap refuses while anything is connected, and says so.)
2. If you can, first make a copy of the current state: `npm run backup`. If the current database is too broken for that, skip this step.
3. Swap a copy in:

   ```
   npm run backup:restore -- latest --replace-live --yes
   ```

   or name a file: `npm run backup:restore -- auto-2026-11-13-0215.dump --replace-live --yes`.
4. It renames the old database to `d2c_growth_before_restore_<number>` (it is **kept, never deleted**), restores the copy under the original name, and counts what came back. If the restore fails, the rename is undone and you are back where you started.
5. Start the app: `npm run app`. Sign in and check the screens and the Import History.
6. When you are sure, the old database can be removed. In a terminal: `psql` into the server and `DROP DATABASE d2c_growth_before_restore_<number>;` (or ask Claude to do it).

### C. "The whole computer is new"

1. Install the project (the README's local setup) and start the database (`npm run db:start`).
2. Copy your saved `uploads/backups` folder back into the project.
3. Create the empty database is done by `npm run db:start`; then restore with situation **B** (use `--replace-live --yes`).
4. Files you imported (`uploads/<brand>/<import>/original.csv`) are **not** in the database backup; they are only kept in `uploads/`. If you want them, copy the whole `uploads` folder too. The data they produced is in the database either way.

## What a backup does not include

- The files in `uploads/` other than the backups (the original imported files). Copy that folder as well if you want them.
- Settings in `.env` (the database password, `AUTH_SECRET`). **Keep a copy of `.env` somewhere safe and private.** If `AUTH_SECRET` is lost or changed, saved platform keys (Shopify, Meta) and authenticator secrets can't be read any more and have to be entered again.
- Anything on the platforms themselves (Shopify, Meta, ...): they are the source, not copies.

## Known limits

- A backup is made only while the app is running. If the computer is off for days, there are no backups for those days; one is made soon after it starts again.
- The scratch database used to verify needs the database user to be allowed to create databases (the project's own user is).
- No encryption of the copies: they are plain files on this computer (like the database itself). Keep the folder private.
