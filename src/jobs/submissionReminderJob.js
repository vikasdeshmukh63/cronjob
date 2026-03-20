/**
 * Submission Reminder Job
 *
 * For every active tender with an upcoming submission deadline (or submission_date),
 * this job:
 *   1. Resolves the email of each person listed on the tender:
 *        - Regional Sales Manager
 *        - Sales Person
 *        - Senior Solution Architect
 *        - Solution Architect Assigned
 *      by matching their name against `full_name` in user_profiles.
 *   2. Sends a styled HTML reminder email to each resolved recipient.
 *   3. Creates an in-app notification row for each recipient (idempotent via dedup_key).
 *
 * Alert thresholds are read from ALERT_DAYS_BEFORE in .env (default: 7, 3, 1 days).
 */

import { Op } from "sequelize";
import { differenceInCalendarDays, parseISO, isValid } from "date-fns";
import { Tender, UserProfile, Notification } from "../db.js";
import { sendEmail } from "../emailService.js";
import { alertDaysBefore } from "../config.js";

// Statuses that mean the tender is closed — no reminders needed
const CLOSED_STATUSES = ["won", "lost"];

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Build a lowercased full_name → email map from all user profiles.
 */
async function buildNameEmailMap() {
  const profiles = await UserProfile.findAll({
    attributes: ["full_name", "email"],
    where: { full_name: { [Op.ne]: null } },
  });
  const map = new Map();
  for (const p of profiles) {
    if (p.full_name && p.email) {
      map.set(p.full_name.trim().toLowerCase(), p.email.trim().toLowerCase());
    }
  }
  return map;
}

/**
 * Resolve a personnel field value to an email address.
 * - If it already contains "@" → treat as direct email.
 * - Otherwise look it up in the name→email map.
 */
function resolveEmail(nameOrEmail, nameEmailMap) {
  if (!nameOrEmail) return null;
  const val = nameOrEmail.trim();
  if (val.includes("@")) return val.toLowerCase();
  return nameEmailMap.get(val.toLowerCase()) ?? null;
}

/**
 * Build the reminder HTML email body.
 */
function buildEmailBody(tender, daysLeft, dateLabel) {
  const headerColor =
    daysLeft <= 1 ? "#dc2626" : daysLeft <= 3 ? "#d97706" : "#1e3a8a";

  const urgencyLabel =
    daysLeft === 0 ? "⚠️ DUE TODAY" :
    daysLeft === 1 ? "⚠️ DUE TOMORROW" :
    `📅 ${daysLeft} days remaining`;

  const deadlineValue =
    tender.submission_deadline || tender.submission_date || "—";

  const fields = [
    ["Tender Name", tender.tender_name || "—"],
    ["Client", tender.client_name || "—"],
    [dateLabel, deadlineValue],
    ["Status", (tender.status || "—").replace(/_/g, " ")],
    ["Priority", tender.priority || "—"],
    [
      "Estimated Value",
      tender.estimated_value
        ? `₹${Number(tender.estimated_value).toLocaleString("en-IN")}`
        : "—",
    ],
    ["Regional Sales Manager", tender.regional_sales_manager || "—"],
    ["Sales Person", tender.sales_person || "—"],
    ["Senior Solution Architect", tender.senior_solution_architect || "—"],
    ["Solution Architect Assigned", tender.solution_architect_assigned || "—"],
  ];

  const tableRows = fields
    .map(
      ([label, value]) => `
      <tr>
        <td style="padding:7px 14px;color:#6b7280;font-size:13px;
                   white-space:nowrap;border-bottom:1px solid #f3f4f6;">${label}</td>
        <td style="padding:7px 14px;font-size:13px;font-weight:500;
                   border-bottom:1px solid #f3f4f6;">${value}</td>
      </tr>`
    )
    .join("");

  return `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
            max-width:620px;margin:0 auto;color:#111827;">

  <!-- Header -->
  <div style="background:${headerColor};padding:24px 28px;
              border-radius:10px 10px 0 0;">
    <h2 style="color:#fff;margin:0 0 6px;font-size:20px;font-weight:700;">
      📋 Tender Submission Reminder
    </h2>
    <p style="color:rgba(255,255,255,0.9);margin:0;font-size:15px;font-weight:600;">
      ${urgencyLabel}
    </p>
  </div>

  <!-- Body -->
  <div style="background:#f9fafb;padding:24px 28px;
              border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px;">

    <p style="margin:0 0 18px;font-size:14px;color:#374151;">
      Please ensure all required documents and submissions are ready
      before the deadline.
    </p>

    <table style="width:100%;border-collapse:collapse;background:#fff;
                  border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
      <thead>
        <tr style="background:#eff6ff;">
          <td colspan="2" style="padding:10px 14px;font-weight:700;font-size:14px;
                                  color:#1e3a8a;border-bottom:1px solid #e5e7eb;">
            Tender Details
          </td>
        </tr>
      </thead>
      <tbody>${tableRows}</tbody>
    </table>

    <p style="margin:20px 0 0;font-size:11px;color:#9ca3af;">
      This is an automated reminder from <strong>Tender Tracker</strong>.
      Do not reply to this email.
    </p>
  </div>
</div>`;
}

// ─── Main Job Function ────────────────────────────────────────────────────────

export async function runSubmissionReminderJob() {
  console.log(`\n[submissionReminderJob] ─── Starting at ${new Date().toISOString()} ───`);
  console.log(`[submissionReminderJob] Alert thresholds: ${alertDaysBefore.join(", ")} day(s) before deadline`);

  // 1. Fetch active tenders with a submission date
  const tenders = await Tender.findAll({
    where: {
      status: { [Op.notIn]: CLOSED_STATUSES },
      [Op.or]: [
        { submission_deadline: { [Op.ne]: null } },
        { submission_date: { [Op.ne]: null } },
      ],
    },
  });

  if (!tenders.length) {
    console.log("[submissionReminderJob] No active tenders with submission dates — nothing to do.");
    return;
  }

  console.log(`[submissionReminderJob] Found ${tenders.length} active tender(s) to evaluate.`);

  // 2. Build name→email lookup table once
  const nameEmailMap = await buildNameEmailMap();
  console.log(`[submissionReminderJob] Loaded ${nameEmailMap.size} user profile(s) for name resolution.`);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let totalEmails = 0;
  let totalNotifications = 0;
  let skipped = 0;

  for (const tender of tenders) {
    // Prefer submission_deadline; fall back to submission_date
    const rawDate = tender.submission_deadline || tender.submission_date;
    const dateLabel = tender.submission_deadline ? "Submission Deadline" : "Submission Date";

    // Parse the date safely
    let dueDate;
    try {
      dueDate = parseISO(String(rawDate));
      if (!isValid(dueDate)) { skipped++; continue; }
    } catch {
      skipped++;
      continue;
    }

    const daysLeft = differenceInCalendarDays(dueDate, today);

    // Only send on configured threshold days
    if (!alertDaysBefore.includes(daysLeft)) continue;

    // 3. Collect personnel → emails
    const rawRecipients = [
      { role: "Regional Sales Manager", value: tender.regional_sales_manager },
      { role: "Sales Person",           value: tender.sales_person },
      { role: "Senior Solution Architect", value: tender.senior_solution_architect },
      { role: "Solution Architect Assigned", value: tender.solution_architect_assigned },
      { role: "Assigned To",            value: tender.assigned_to },
    ];

    const resolvedEmails = rawRecipients
      .map(({ role, value }) => {
        const email = resolveEmail(value, nameEmailMap);
        if (!email) {
          if (value) {
            console.warn(`  [!] Could not resolve email for ${role}: "${value}"`);
          }
        }
        return email;
      })
      .filter(Boolean);

    const uniqueEmails = [...new Set(resolvedEmails)];

    if (!uniqueEmails.length) {
      console.log(`  [skip] "${tender.tender_name}" — no resolvable recipient emails.`);
      continue;
    }

    const subject =
      daysLeft === 0
        ? `🚨 TENDER DUE TODAY: ${tender.tender_name}`
        : daysLeft === 1
        ? `⚠️ Tender Submission TOMORROW: ${tender.tender_name}`
        : `📋 Tender Reminder (${daysLeft} days): ${tender.tender_name}`;

    const notifMessage =
      daysLeft === 0
        ? `Submission deadline TODAY for "${tender.tender_name}"`
        : daysLeft === 1
        ? `Submission deadline TOMORROW for "${tender.tender_name}"`
        : `Submission deadline in ${daysLeft} days for "${tender.tender_name}"`;

    const emailBody = buildEmailBody(tender, daysLeft, dateLabel);

    console.log(`\n  Tender: "${tender.tender_name}" — ${daysLeft} day(s) left`);
    console.log(`  Recipients (${uniqueEmails.length}): ${uniqueEmails.join(", ")}`);

    for (const email of uniqueEmails) {
      const dedupKey = `submission_reminder_${tender.id}_${daysLeft}d_${email}`;

      // 4a. Create in-app notification (idempotent)
      try {
        const [, created] = await Notification.findOrCreate({
          where: { dedup_key: dedupKey },
          defaults: {
            user_email: email,
            type: "due_date",
            message: notifMessage,
            dedup_key: dedupKey,
            tender_id: tender.id,
            tender_name: tender.tender_name,
            is_read: false,
          },
        });
        if (created) {
          totalNotifications++;
          console.log(`  ✓ In-app notification created for ${email}`);
        } else {
          console.log(`  ~ Notification already exists for ${email} (skipping duplicate)`);
        }
      } catch (err) {
        console.error(`  ✗ Failed to create notification for ${email}: ${err.message}`);
      }

      // 4b. Send reminder email
      try {
        await sendEmail({ to: email, subject, body: emailBody });
        totalEmails++;
      } catch {
        // Error already logged by emailService
      }
    }
  }

  console.log(`\n[submissionReminderJob] ─── Complete ───`);
  console.log(`  Emails sent      : ${totalEmails}`);
  console.log(`  Notifications    : ${totalNotifications} new`);
  if (skipped) console.log(`  Skipped (bad date): ${skipped}`);
}
