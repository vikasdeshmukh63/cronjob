/**
 * Tender Tracker — Cron Service
 *
 * Entry point. Connects to the database, schedules the daily submission
 * reminder job, and optionally fires it once on startup when
 *   RUN_NOW=true
 * is set in the environment (handy for testing).
 *
 * Start:
 *   npm start          → production (waits for first cron tick)
 *   npm run dev        → dev with nodemon hot-reload
 *   RUN_NOW=true npm start  → fire immediately + keep running on schedule
 */

import "./src/config.js"; // loads .env first
import cron from "node-cron";
import { connectDB } from "./src/db.js";
import { runSubmissionReminderJob } from "./src/jobs/submissionReminderJob.js";
import { runTaskDueReminderJob } from "./src/jobs/taskDueReminderJob.js";
import { cronSchedule } from "./src/config.js";

async function runAllDailyJobs() {
  console.log(`\n[cron-service] Triggered at ${new Date().toISOString()}`);
  try {
    await runSubmissionReminderJob();
  } catch (err) {
    console.error("[cron-service] Submission reminder job error:", err.message);
  }
  try {
    await runTaskDueReminderJob();
  } catch (err) {
    console.error("[cron-service] Task due reminder job error:", err.message);
  }
}

async function main() {
  // Verify DB connection before scheduling
  await connectDB();

  console.log(`[cron-service] Scheduling daily jobs → "${cronSchedule}"`);
  console.log("  • Tender submission reminders (ALERT_DAYS_BEFORE)");
  console.log("  • Task due reminders (TASK_DUE_DAYS_BEFORE, default: 1 day before)");

  cron.schedule(cronSchedule, runAllDailyJobs);

  // Run immediately if RUN_NOW=true (useful for manual testing)
  if (process.env.RUN_NOW === "true") {
    console.log("[cron-service] RUN_NOW=true — executing all jobs immediately…");
    try {
      await runAllDailyJobs();
    } catch (err) {
      console.error("[cron-service] Error during immediate run:", err.message);
    }
  }

  console.log("[cron-service] Service is running. Waiting for next scheduled trigger…");
}

main().catch((err) => {
  console.error("[cron-service] Fatal startup error:", err.message);
  process.exit(1);
});
