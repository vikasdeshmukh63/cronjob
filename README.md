# Tender Tracker — Cron Service

Standalone Node.js service that runs scheduled jobs for the Tender Tracker platform.

## What it does

**Submission Reminder Job** — runs daily at **8:00 AM** (configurable).

**Submission reminders** — for every active tender whose `submission_deadline` (or `submission_date`) falls **7, 3, or 1 day(s)** away (configurable) it:

1. Resolves the email of each person listed on the tender:
   - Regional Sales Manager
   - Sales Person
   - Senior Solution Architect
   - Solution Architect Assigned
2. Sends each person a styled HTML reminder email.
3. Creates an in-app notification for each person (visible in the bell icon in the portal).
   Notifications are **idempotent** — the same alert is never created twice for the same user + threshold combination.

**Task due reminders** — for every open task (not `completed`) with a `due_date`, when the due date is **N calendar day(s)** away (default **N = 1**, i.e. tomorrow), each assignee gets:

1. An HTML email with task title, tender name, due date, and priority.
2. An in-app notification (`type: task_due`) in the portal bell.

Configure N with `TASK_DUE_DAYS_BEFORE` (comma-separated for multiple thresholds, e.g. `1,2`).

## Setup

```bash
cd cronjob
npm install
```

Copy `.env` (already pre-filled with your DB and SMTP settings):

```env
DB_HOST=...
DB_PORT=5432
DB_NAME=...
DB_USER=...
DB_PASSWORD=...
DB_SSL=true

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASS=...

# Cron schedule (default: 8:00 AM daily)
CRON_SCHEDULE=0 8 * * *

# Alert thresholds in days
ALERT_DAYS_BEFORE=7,3,1

# Task due: days before due_date to email + notify assignees (default 1)
TASK_DUE_DAYS_BEFORE=1
```

## Running

| Command | Description |
|---------|-------------|
| `npm start` | Start in production mode |
| `npm run dev` | Start with nodemon (hot-reload) |
| `RUN_NOW=true npm start` | Fire the submission reminder job once on startup, then keep the scheduler running |
| `npm run run-job-once` | Connect to DB, run the reminder job **once**, then exit (no cron) |

### Test SMTP to one email (immediate, no DB)

Use this to verify Gmail/SMTP without waiting for tender dates:

```bash
cd cronjob
npm run test-email -- your.name@company.com
```

Or put `TEST_EMAIL=your.name@company.com` in `.env` and run:

```bash
npm run test-email
```

**Windows (cmd):** `set TEST_EMAIL=you@x.com&& npm run test-email`

**Windows (PowerShell):** `$env:TEST_EMAIL="you@x.com"; npm run test-email`

### Test the full reminder job immediately

This still only sends mail when a tender’s submission date is **exactly** 7, 3, or 1 days away (see `ALERT_DAYS_BEFORE`):

```bash
npm run run-job-once
# or
RUN_NOW=true npm start
```

## Project structure

```
cronjob/
├── index.js                    ← Entry point, scheduler setup
├── .env                        ← Environment variables
├── package.json
└── src/
    ├── config.js               ← Reads .env, exports typed config
    ├── db.js                   ← Sequelize connection + model definitions
    ├── emailService.js         ← Nodemailer wrapper
    ├── test-email.js           ← One-off SMTP test to any address
    ├── run-job-once.js         ← Run reminder job once and exit
    └── jobs/
        ├── submissionReminderJob.js  ← Tender submission reminders
        └── taskDueReminderJob.js     ← Task due (email + in-app)
```
