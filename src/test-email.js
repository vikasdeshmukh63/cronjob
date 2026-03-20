/**
 * Send a single test email immediately (SMTP smoke test).
 *
 * Usage:
 *   npm run test-email -- your.name@company.com
 *   node src/test-email.js your.name@company.com
 *
 * Or set in .env:
 *   TEST_EMAIL=your.name@company.com
 *   npm run test-email
 *
 * No database connection required — only loads .env and uses Nodemailer.
 */

import "./config.js";
import { sendEmail } from "./emailService.js";

const to =
  process.argv[2]?.trim() ||
  process.env.TEST_EMAIL?.trim();

if (!to || !to.includes("@")) {
  console.error(`
Usage — pick one:

  npm run test-email -- you@example.com

  node src/test-email.js you@example.com

  TEST_EMAIL=you@example.com npm run test-email
`);
  process.exit(1);
}

const subject = "Tender Tracker — cron service SMTP test";
const body = `
<div style="font-family:sans-serif;max-width:480px;margin:0 auto;color:#111827;">
  <h2 style="color:#1e3a8a;margin:0 0 12px;">SMTP test OK</h2>
  <p style="margin:0 0 8px;">This email was sent by the <strong>tendertracker-cronjob</strong> test script.</p>
  <p style="margin:0;font-size:12px;color:#6b7280;">Sent at ${new Date().toISOString()}</p>
</div>
`;

try {
  await sendEmail({ to, subject, body });
  console.log(`[test-email] Sent to ${to}`);
  process.exit(0);
} catch (err) {
  console.error("[test-email] Failed:", err.message);
  process.exit(1);
}
