/**
 * Run all reminder jobs once and exit (no cron loop).
 * Uses same .env as the main service.
 *
 *   npm run run-job-once
 */

import "./config.js";
import { connectDB } from "./db.js";
import { runSubmissionReminderJob } from "./jobs/submissionReminderJob.js";
import { runTaskDueReminderJob } from "./jobs/taskDueReminderJob.js";

await connectDB();
try {
  await runSubmissionReminderJob();
  await runTaskDueReminderJob();
} catch (err) {
  console.error("[run-job-once]", err);
  process.exit(1);
}
process.exit(0);
