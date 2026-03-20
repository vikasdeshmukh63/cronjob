import nodemailer from "nodemailer";
import { emailConfig } from "./config.js";

let transporter = null;

if (emailConfig.host && emailConfig.user && emailConfig.pass) {
  transporter = nodemailer.createTransport({
    host: emailConfig.host,
    port: emailConfig.port,
    secure: emailConfig.secure,
    auth: {
      user: emailConfig.user,
      pass: emailConfig.pass,
    },
  });
  console.log("[emailService] SMTP transporter ready.");
} else {
  console.warn("[emailService] SMTP config incomplete — emails will be logged only.");
}

/**
 * Send a single email.
 * @param {{ to: string, subject: string, body: string }} options
 */
export async function sendEmail({ to, subject, body }) {
  if (!transporter) {
    console.log(`[emailService] (disabled) Would send to ${to}: ${subject}`);
    return;
  }
  try {
    await transporter.sendMail({
      from: `"Tender Tracker" <${emailConfig.from || emailConfig.user}>`,
      to,
      subject,
      html: body,
    });
    console.log(`[emailService] ✓ Sent to ${to} — "${subject}"`);
  } catch (err) {
    console.error(`[emailService] ✗ Failed to ${to}: ${err.message}`);
    throw err;
  }
}
