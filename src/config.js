import dotenv from "dotenv";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

export const dbConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || "tendertracker",
  username: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
  dialect: "postgres",
  logging: false,
  ssl: process.env.DB_SSL === "true",
};

export const emailConfig = {
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === "true",
  user: process.env.SMTP_USER,
  pass: process.env.SMTP_PASS,
  from: process.env.SMTP_FROM || process.env.SMTP_USER,
};

export const cronSchedule = process.env.CRON_SCHEDULE || "0 8 * * *";

export const alertDaysBefore = (process.env.ALERT_DAYS_BEFORE || "7,3,1")
  .split(",")
  .map((n) => Number(n.trim()))
  .filter((n) => !isNaN(n) && n > 0);

/** Calendar days before task due_date to send reminder (default: 1 = tomorrow). Comma-separated OK, e.g. "1,2". */
export const taskDueAlertDaysBefore = (process.env.TASK_DUE_DAYS_BEFORE || "1")
  .split(",")
  .map((n) => Number(n.trim()))
  .filter((n) => !isNaN(n) && n > 0);
