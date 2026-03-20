import { Sequelize, DataTypes } from "sequelize";
import { dbConfig } from "./config.js";

const sequelize = new Sequelize(
  dbConfig.database,
  dbConfig.username,
  dbConfig.password,
  {
    host: dbConfig.host,
    port: dbConfig.port,
    dialect: dbConfig.dialect,
    logging: false,
    dialectOptions: dbConfig.ssl
      ? { ssl: { require: true, rejectUnauthorized: false } }
      : {},
  }
);

// ── Minimal model definitions (read-only, no sync needed) ───────────────────

export const Tender = sequelize.define(
  "Tender",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true },
    team: DataTypes.STRING,
    status: DataTypes.STRING,
    tender_name: DataTypes.STRING,
    client_name: DataTypes.STRING,
    priority: DataTypes.STRING,
    estimated_value: DataTypes.INTEGER,
    regional_sales_manager: DataTypes.STRING,
    sales_person: DataTypes.STRING,
    senior_solution_architect: DataTypes.STRING,
    solution_architect_assigned: DataTypes.STRING,
    assigned_to: DataTypes.STRING,
    submission_date: DataTypes.DATEONLY,
    submission_deadline: DataTypes.DATEONLY,
    prebid_date: DataTypes.DATEONLY,
    presentation_date: DataTypes.DATEONLY,
    meeting_date: DataTypes.DATEONLY,
    contact_email: DataTypes.STRING,
  },
  { tableName: "tenders", timestamps: true, underscored: true }
);

export const Task = sequelize.define(
  "Task",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true },
    tenderId: DataTypes.INTEGER,
    title: DataTypes.STRING,
    description: DataTypes.TEXT,
    status: DataTypes.STRING,
    priority: DataTypes.STRING,
    due_date: DataTypes.DATEONLY,
    assigned_to: DataTypes.STRING,
    assignees: DataTypes.JSONB,
  },
  { tableName: "tasks", timestamps: true, underscored: true }
);

export const UserProfile = sequelize.define(
  "UserProfile",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true },
    email: DataTypes.STRING,
    full_name: DataTypes.STRING,
    team: DataTypes.STRING,
  },
  { tableName: "user_profiles", timestamps: true, underscored: true }
);

export const Notification = sequelize.define(
  "Notification",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_email: DataTypes.STRING,
    message: DataTypes.TEXT,
    type: DataTypes.STRING,
    dedup_key: DataTypes.STRING,
    tender_id: DataTypes.INTEGER,
    tender_name: DataTypes.STRING,
    is_read: { type: DataTypes.BOOLEAN, defaultValue: false },
  },
  { tableName: "notifications", timestamps: true, underscored: true }
);

export async function connectDB() {
  await sequelize.authenticate();
  console.log("[db] Connected to database.");
}

export default sequelize;
