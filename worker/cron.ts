// Daily job, 00:00 UTC (02:00 Africa/Gaborone). Each step is batched and safe
// to re-run; a failure in one step doesn't stop the others.
import { expireDue, purgeDue, trimAudit } from "./lib/lifecycle";
import { getSystemSettings } from "./lib/settings";
import { cleanStaleUploads } from "./routes/admin-uploads";
import { cleanSiteAssets } from "./routes/admin-settings";

export async function runDailyJob(env: Env, at = Date.now()): Promise<Record<string, unknown>> {
  const settings = await getSystemSettings(env.DB);
  const report: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      const r = await fn();
      report[name] = Array.isArray(r) ? r.length : r;
    } catch (err) {
      report[name] = "failed";
      console.error(`daily job: ${name} failed`, err);
    }
  };
  await step("expired", () => expireDue(env.DB, { now: at, graceDays: settings.graceDays }));
  await step("purged", () => purgeDue(env.DB, env.BUCKET, { now: at }));
  await step("uploads_removed", () => cleanStaleUploads(env, at));
  await step("site_images_removed", () => cleanSiteAssets(env, at));
  await step("audit_trimmed", () => trimAudit(env.DB, at));
  // Chat limits: per-IP windows older than a day are finished. Daily counts stay a year (reports).
  await step("chat_limits_cleared", async () => {
    const r = await env.DB.batch([
      env.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(at - 86_400_000),
      env.DB.prepare("DELETE FROM chat_usage WHERE day < ?").bind(new Date(at - 366 * 86_400_000).toISOString().slice(0, 10)),
    ]);
    return r[0].meta.changes;
  });
  console.log("daily job", JSON.stringify(report));
  return report;
}
