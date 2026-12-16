import { uuid, text, integer, doublePrecision, timestamp, date, unique, foreignKey, index, check, pgPolicy } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { dealflow, workspaces, members } from "./identity";

export const stages = dealflow.table("stages", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull(),
  position: integer("position").notNull(),
  type: text("type").notNull().default("open"),
}, t => [
  unique("stage_workspace_identity").on(t.workspaceId, t.id),
  check("valid_stage_type", sql`${t.type} in ('open','won','lost')`),
  pgPolicy("stage_isolation",{for:"all",to:"public",
    using:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
    withCheck:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
  }),
]).enableRLS();

// One tenant-scoped relational record table. Kind is always checked by the API.
export const records = dealflow.table("records", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  name: text("name").notNull().default(""),
  title: text("title").notNull().default(""),
  website: text("website").notNull().default(""),
  industry: text("industry").notNull().default(""),
  notes: text("notes").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  jobTitle: text("job_title").notNull().default(""),
  companyId: uuid("company_id"),
  contactId: uuid("contact_id"),
  ownerId: uuid("owner_id"),
  stageId: uuid("stage_id"),
  value: doublePrecision("value").notNull().default(0),
  expectedCloseDate: date("expected_close_date", { mode: "string" }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  position: doublePrecision("position").notNull().default(1024),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  unique("record_workspace_identity").on(t.workspaceId, t.id),
  index("records_workspace_kind").on(t.workspaceId, t.kind),
  index("records_stage_position").on(t.workspaceId, t.stageId, t.position),
  foreignKey({ columns: [t.workspaceId, t.companyId], foreignColumns: [t.workspaceId, t.id], name: "record_company_tenant" }),
  foreignKey({ columns: [t.workspaceId, t.contactId], foreignColumns: [t.workspaceId, t.id], name: "record_contact_tenant" }),
  foreignKey({ columns: [t.workspaceId, t.ownerId], foreignColumns: [members.workspaceId, members.id], name: "record_owner_tenant" }),
  foreignKey({ columns: [t.workspaceId, t.stageId], foreignColumns: [stages.workspaceId, stages.id], name: "record_stage_tenant" }),
  check("valid_record_kind", sql`${t.kind} in ('companies','contacts','deals')`),
  check("valid_deal_value", sql`${t.value} >= 0 and ${t.value} < 1000000000000`),
  pgPolicy("record_isolation",{for:"all",to:"public",
    using:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
    withCheck:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
  }),
]).enableRLS();
export const invitations = dealflow.table("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  status: text("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [
  check("valid_invite_role", sql`${t.role} in ('admin','member')`),
  check("valid_invite_status", sql`${t.status} in ('pending','used','revoked')`),
  pgPolicy("invite_isolation",{for:"all",to:"public",
    using:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid OR ${t.tokenHash} = current_setting('app.invite_hash', true)`,
    withCheck:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
  }),
]).enableRLS();
export const audit = dealflow.table("audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [pgPolicy("audit_isolation",{for:"all",to:"public",
  using:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
  withCheck:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
})]).enableRLS();
