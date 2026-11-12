// The import worker: claims queued imports from the database and processes them. Run with
// `npm run worker` (or just `npm run dev`, which starts it alongside the web app).
import "dotenv/config";
import { refreshAllAlerts } from "@/lib/alerts/evaluate";
import { db } from "@/lib/db";
import { claimNextJob, markFailed, recoverStuckJobs, runImport, runValidation } from "@/lib/imports/jobs";

const POLL_MS = 1500;
// Alerts about how old a file is change with the clock, not with an import, so they are checked on a timer too.
const ALERT_CHECK_MS = 15 * 60 * 1000;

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

  let lastAlertCheck = 0;
  for (;;) {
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
