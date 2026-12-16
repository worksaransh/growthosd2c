// The import worker: claims queued imports from the database and processes them. Run with
// `npm run worker` (or just `npm run dev`, which starts it alongside the web app).
import "dotenv/config";
import { refreshAllAlerts } from "@/lib/alerts/evaluate";
import { db } from "@/lib/db";
import { backupNow, isBackupDue } from "@/lib/backup/run";
import { recoverStuckSyncs, syncTick } from "@/lib/connections/runner";
import { sendDueSchedules } from "@/lib/reports/deliver";
import { claimNextJob, markFailed, recoverStuckJobs, runImport, runValidation } from "@/lib/imports/jobs";

const POLL_MS = 1500;
// Alerts about how old a file is change with the clock, not with an import, so they are checked on a timer too.
const ALERT_CHECK_MS = 15 * 60 * 1000;
// Connections (API keys the app reads by itself) are looked at twice a minute; a platform is only read when its own time has come.
const SYNC_CHECK_MS = 30 * 1000;
// Whether a backup is due is looked at every 15 minutes (the policy decides: by default one every 24 hours). D2C_BACKUP=off turns it off.
// Scheduled report emails: whether one is due is looked at every 5 minutes.
const REPORT_CHECK_MS = 5 * 60 * 1000;
const BACKUP_CHECK_MS = 15 * 60 * 1000;
const FIRST_BACKUP_CHECK_MS = 2 * 60 * 1000;

const stamp = () => new Date().toLocaleTimeString("en-GB");
const log = (message: string) => console.log(`[worker ${stamp()}] ${message}`);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function shutDown() {
  // Anything mid-flight is re-queued by recoverStuckJobs on the next start.
  log("stopping");
  void db.$disconnect().finally(() => process.exit(0));
}
process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);

// Started by `npm run dev`: if that launcher is killed without a chance to clean up, don't linger on as an orphan.
const launcher = Number(process.env.D2C_PARENT_PID);
if (launcher) {
  setInterval(() => {
    try {
      process.kill(launcher, 0);
    } catch {
      shutDown();
    }
  }, 5000).unref();
}

async function main() {
  const resumed = await recoverStuckJobs();
  log(resumed > 0 ? `started; re-queued ${resumed} interrupted job(s)` : "started");
  try {
    const released = await recoverStuckSyncs();
    if (released > 0) log(`released ${released} connection(s) that were cut off in the middle of a read`);
  } catch (error) {
    log(`couldn't check connections: ${error instanceof Error ? error.message : error}`);
  }

  let lastAlertCheck = 0;
  let lastSyncCheck = 0;
  let lastReportCheck = 0;
  let lastBackupCheck = Date.now() - BACKUP_CHECK_MS + FIRST_BACKUP_CHECK_MS;
  let backingUp = false;
  for (;;) {
    if (process.env.D2C_BACKUP !== "off" && !backingUp && Date.now() - lastBackupCheck >= BACKUP_CHECK_MS) {
      lastBackupCheck = Date.now();
      try {
        if (isBackupDue()) {
          backingUp = true;
          log("backup: starting");
          // Not awaited: a backup takes a while and the import loop must go on. The result is on the Backups screen.
          void backupNow({ log: (message) => log(`backup: ${message}`) })
            .then((result) => log(result.ok ? `backup: done, ${result.record.name}${result.removed.length > 0 ? `, removed ${result.removed.length} old` : ""}` : `backup: FAILED at ${result.step}: ${result.message}`))
            .catch((error) => log(`backup: FAILED: ${error instanceof Error ? error.message : error}`))
            .finally(() => {
              backingUp = false;
            });
        }
      } catch (error) {
        log(`couldn't check whether a backup is due: ${error instanceof Error ? error.message : error}`);
      }
    }
    if (Date.now() - lastSyncCheck >= SYNC_CHECK_MS) {
      lastSyncCheck = Date.now();
      try {
        // Starts what is due and returns at once: a read waits on this same loop to import what it fetched, so it must never block it.
        const started = await syncTick(undefined, log);
        if (started > 0) log(`started reading ${started} connection(s)`);
      } catch (error) {
        log(`couldn't start connection reads: ${error instanceof Error ? error.message : error}`);
      }
    }
    if (Date.now() - lastReportCheck >= REPORT_CHECK_MS) {
      lastReportCheck = Date.now();
      try {
        const sent = await sendDueSchedules();
        if (sent > 0) log(`emailed ${sent} scheduled report(s)`);
      } catch (error) {
        log(`couldn't send scheduled reports: ${error instanceof Error ? error.message : error}`);
      }
    }
    if (Date.now() - lastAlertCheck >= ALERT_CHECK_MS) {
      lastAlertCheck = Date.now();
      try {
        const checked = await refreshAllAlerts();
        if (checked > 0) log(`alerts checked for ${checked} business(es)`);
      } catch (error) {
        log(`couldn't check alerts: ${error instanceof Error ? error.message : error}`);
      }
    }
    let job;
    try {
      job = await claimNextJob();
    } catch (error) {
      log(`couldn't check for work: ${error instanceof Error ? error.message : error}`);
    }
    if (!job) {
      await sleep(POLL_MS);
      continue;
    }

    log(`${job.kind} ${job.id}: started`);
    const began = Date.now();
    try {
      await (job.kind === "validate" ? runValidation(job.id) : runImport(job.id));
      log(`${job.kind} ${job.id}: done in ${((Date.now() - began) / 1000).toFixed(1)}s`);
    } catch (error) {
      log(`${job.kind} ${job.id}: FAILED: ${error instanceof Error ? error.message : error}`);
      await markFailed(job.id, error).catch(() => undefined);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
