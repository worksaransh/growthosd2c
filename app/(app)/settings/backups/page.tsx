import { PageHeader } from "@/components/ui/PageHeader";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { BackUpNow } from "@/features/backups/BackUpNow";
import { formatWhen } from "@/features/imports/format";
import { isOwner } from "@/lib/access/permissions";
import { defaultBackupDir, lastVerifiedAt, listBackups, readLastAttempt } from "@/lib/backup/run";
import { policyFromEnv } from "@/lib/backup/policy";
import { getBusiness } from "@/lib/business";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

// Read on every visit: the folder changes whenever a backup is made.
export const dynamic = "force-dynamic";

const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const ago = (date: Date, now: Date) => {
  const hours = Math.floor((now.getTime() - date.getTime()) / 3_600_000);
  return hours < 1 ? "less than an hour ago" : hours < 48 ? `${hours} hour${hours === 1 ? "" : "s"} ago` : `${Math.floor(hours / 24)} days ago`;
};

export default async function BackupsPage() {
  const user = await requireUser();
  if (!isOwner(user.roles)) return <AccessDenied />;
  const business = await getBusiness(user.businessId);
  const dir = defaultBackupDir();
  const now = new Date();
  const records = listBackups(dir);
  const last = lastVerifiedAt(dir);
  const attempt = readLastAttempt(dir);
  const policy = policyFromEnv(process.env);
  const stale = last === null || now.getTime() - last.getTime() > policy.everyHours * 2 * 3_600_000;

  return (
    <>
      <PageHeader title="Backups" description={findModule("/settings/backups")?.description} />
      <div className="flex flex-col gap-6">
        {last ? (
          <Notice tone={stale ? "warning" : "success"} title={`Last verified backup: ${formatWhen(last.toISOString(), business.timezone)} (${ago(last, now)})`}>
            {stale
              ? `That is older than it should be: a backup is made every ${policy.everyHours} hours while the app is running, so the app may not have been running. `
              : ""}
            It was restored into a scratch database and every table matched, so it is known to work.
          </Notice>
        ) : (
          <Notice tone="warning" title="No verified backup yet">
            A backup is made automatically {policy.everyHours} hours after the last one while the app is running (the first, within a few minutes of it starting). You can also make one now.
          </Notice>
        )}
        {attempt && !attempt.ok && (
          <Notice tone="error" title={`The last attempt failed (${formatWhen(attempt.at, business.timezone)})`}>
            {attempt.message}
          </Notice>
        )}

        <BackUpNow />

        <section aria-labelledby="copies-title" className="flex flex-col gap-3">
          <h2 id="copies-title" className="text-base font-semibold">
            Copies kept
          </h2>
          {records.length === 0 ? (
            <p className="text-sm text-ink-2">None yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                    <th className="px-3 py-2 font-medium">Made</th>
                    <th className="px-3 py-2 font-medium">Size</th>
                    <th className="px-3 py-2 font-medium">Contents</th>
                    <th className="px-3 py-2 font-medium">Proven to restore</th>
                  </tr>
                </thead>
                <tbody>
                  {records.slice(0, 30).map((record) => (
                    <tr key={record.name} className="border-b border-line last:border-0">
                      <td className="px-3 py-2">{formatWhen(record.createdAt, business.timezone)}</td>
                      <td className="px-3 py-2 tabular-nums">{size(record.sizeBytes)}</td>
                      <td className="px-3 py-2">{record.tables > 0 ? `${record.tables} tables, ${record.rows.toLocaleString("en-IN")} rows` : "not recorded"}</td>
                      <td className="px-3 py-2">{record.verified ? "Yes" : <span title={record.problems[0]}>No: {record.problems[0] ?? "not checked"}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="rules-title" className="flex flex-col gap-2 text-sm text-ink-2">
          <h2 id="rules-title" className="text-base font-semibold text-ink">
            How it works
          </h2>
          <p>
            The copies are files on this computer, in <code className="rounded bg-wash px-1">{dir}</code>. They are never sent anywhere and can&apos;t be downloaded through the app. Copy that folder to a drive or a cloud folder that
            isn&apos;t this computer now and then: a backup on the same disk doesn&apos;t help if the disk is lost.
          </p>
          <p>
            Kept: the newest copy of each of the last {policy.keepDaily} days, {policy.keepWeekly} weeks and {policy.keepMonthly} months that have one. Older copies are removed, only the ones this screen made; the copies made before an update
            are never removed. Change the settings in <code className="rounded bg-wash px-1">.env</code> (D2C_BACKUP_EVERY_HOURS, D2C_BACKUP_KEEP_DAILY, D2C_BACKUP_KEEP_WEEKLY, D2C_BACKUP_KEEP_MONTHLY) and restart the app.
          </p>
          <p>
            To restore, see the steps in <code className="rounded bg-wash px-1">docs/backup-restore.md</code>: <code className="rounded bg-wash px-1">npm run backup:restore</code> puts a copy in a new database first, so nothing is overwritten.
          </p>
        </section>
      </div>
    </>
  );
}
