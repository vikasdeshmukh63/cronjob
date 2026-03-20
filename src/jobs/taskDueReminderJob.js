/**
 * Task due reminder job
 *
 * For each open task with a due_date, when the due date is exactly N calendar
 * day(s) away (default N = 1, configurable via TASK_DUE_DAYS_BEFORE in .env):
 *   - Sends an HTML email to every assignee (assignees[] + assigned_to).
 *   - Creates an in-app notification per assignee (idempotent via dedup_key).
 *
 * Assignee values may be emails or profile full names (resolved via user_profiles).
 */

import { Op } from "sequelize";
import { differenceInCalendarDays, parseISO, isValid } from "date-fns";
import { Task, Tender, UserProfile, Notification } from "../db.js";
import { sendEmail } from "../emailService.js";
import { taskDueAlertDaysBefore } from "../config.js";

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

function collectAssigneeEmails(task, nameEmailMap) {
  const out = new Set();
  const add = (val) => {
    if (!val) return;
    const v = String(val).trim();
    if (!v) return;
    if (v.includes("@")) {
      out.add(v.toLowerCase());
      return;
    }
    const email = nameEmailMap.get(v.toLowerCase());
    if (email) out.add(email);
  };
  if (Array.isArray(task.assignees)) {
    task.assignees.forEach(add);
  }
  add(task.assigned_to);
  return [...out];
}

function buildTaskEmailBody(task, tenderName, daysLeft) {
  const headerColor = daysLeft <= 1 ? "#dc2626" : "#1e3a8a";
  const when =
    daysLeft === 0
      ? "due TODAY"
      : daysLeft === 1
      ? "due TOMORROW"
      : `due in ${daysLeft} days`;

  const desc = task.description
    ? `<p style="margin:12px 0 0;font-size:13px;color:#4b5563;">${String(task.description).slice(0, 500)}${String(task.description).length > 500 ? "…" : ""}</p>`
    : "";

  return `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;color:#111827;">
  <div style="background:${headerColor};padding:20px 24px;border-radius:8px 8px 0 0;">
    <h2 style="color:#fff;margin:0;font-size:18px;">📋 Task reminder</h2>
    <p style="color:rgba(255,255,255,0.9);margin:8px 0 0;font-size:14px;">Your task is <strong>${when}</strong></p>
  </div>
  <div style="background:#f9fafb;padding:22px 24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;">
    <table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:8px 12px;color:#6b7280;font-size:13px;width:140px;">Task</td><td style="padding:8px 12px;font-size:14px;font-weight:600;">${escapeHtml(task.title || "—")}</td></tr>
      <tr><td style="padding:8px 12px;color:#6b7280;font-size:13px;">Tender</td><td style="padding:8px 12px;font-size:13px;">${escapeHtml(tenderName || "—")}</td></tr>
      <tr><td style="padding:8px 12px;color:#6b7280;font-size:13px;">Due date</td><td style="padding:8px 12px;font-size:13px;">${escapeHtml(String(task.due_date))}</td></tr>
      <tr><td style="padding:8px 12px;color:#6b7280;font-size:13px;">Priority</td><td style="padding:8px 12px;font-size:13px;text-transform:capitalize;">${escapeHtml(task.priority || "—")}</td></tr>
    </table>
    ${desc}
    <p style="margin:18px 0 0;font-size:11px;color:#9ca3af;">Automated message from <strong>Tender Tracker</strong>.</p>
  </div>
</div>`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function runTaskDueReminderJob() {
  console.log(`\n[taskDueReminderJob] ─── Starting at ${new Date().toISOString()} ───`);
  console.log(
    `[taskDueReminderJob] Alert when due date is this many day(s) away: ${taskDueAlertDaysBefore.join(", ")}`
  );

  if (!taskDueAlertDaysBefore.length) {
    console.log("[taskDueReminderJob] No thresholds configured — skip.");
    return;
  }

  const tasks = await Task.findAll({
    where: {
      due_date: { [Op.ne]: null },
      status: { [Op.notIn]: ["completed"] },
    },
  });

  if (!tasks.length) {
    console.log("[taskDueReminderJob] No open tasks with due dates.");
    return;
  }

  const nameEmailMap = await buildNameEmailMap();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let emailsSent = 0;
  let notificationsNew = 0;

  for (const task of tasks) {
    let dueDate;
    try {
      dueDate = parseISO(String(task.due_date));
      if (!isValid(dueDate)) continue;
    } catch {
      continue;
    }

    const daysLeft = differenceInCalendarDays(dueDate, today);
    if (!taskDueAlertDaysBefore.includes(daysLeft)) continue;

    const recipients = collectAssigneeEmails(task, nameEmailMap);
    if (!recipients.length) {
      console.log(`  [skip] Task #${task.id} "${task.title}" — no resolvable assignee emails.`);
      continue;
    }

    let tenderName = null;
    let tenderId = task.tenderId ?? task.tender_id;
    if (tenderId) {
      const tender = await Tender.findByPk(tenderId, { attributes: ["tender_name"] });
      tenderName = tender?.tender_name ?? null;
    }

    const subject =
      daysLeft === 0
        ? `🚨 Task due TODAY: ${task.title}`
        : daysLeft === 1
        ? `⚠️ Task due TOMORROW: ${task.title}`
        : `📋 Task due in ${daysLeft} days: ${task.title}`;

    const notifMessage =
      daysLeft === 0
        ? `Task due TODAY: "${task.title}"`
        : daysLeft === 1
        ? `Task due TOMORROW: "${task.title}"`
        : `Task due in ${daysLeft} days: "${task.title}"`;

    const body = buildTaskEmailBody(task, tenderName, daysLeft);

    console.log(
      `\n  Task #${task.id} "${task.title}" — ${daysLeft}d left → ${recipients.length} recipient(s)`
    );

    for (const email of recipients) {
      const dedupKey = `task_due_${daysLeft}d_${task.id}_${email}`;

      try {
        const [, created] = await Notification.findOrCreate({
          where: { dedup_key: dedupKey },
          defaults: {
            user_email: email,
            type: "task_due",
            message: notifMessage,
            dedup_key: dedupKey,
            tender_id: tenderId || null,
            tender_name: task.title,
            is_read: false,
          },
        });
        if (created) {
          notificationsNew++;
          console.log(`  ✓ In-app notification → ${email}`);
        }
      } catch (err) {
        console.error(`  ✗ Notification failed for ${email}: ${err.message}`);
      }

      try {
        await sendEmail({ to: email, subject, body });
        emailsSent++;
      } catch {
        // logged in sendEmail
      }
    }
  }

  console.log(`\n[taskDueReminderJob] ─── Complete ─── emails: ${emailsSent}, new notifications: ${notificationsNew}`);
}
