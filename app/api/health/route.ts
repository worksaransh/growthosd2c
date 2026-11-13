import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const DATABASE_WAIT_MS = 3000;

/**
 * "Is the app up, and can it reach its database?" The launcher waits on this before opening a window, and the installed app's
 * "not running" page polls it. It says nothing about the business, and (like every /api route) it is not behind the sign-in, so a
 * program can ask without a login.
 */
export async function GET() {
  let database = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("database did not answer")), DATABASE_WAIT_MS);
      }),
    ]);
    database = true;
  } catch {
    // reported below: the app is up but the database is not
  } finally {
    clearTimeout(timer);
  }
  return Response.json({ ok: database, database, mode: process.env.NODE_ENV }, { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
