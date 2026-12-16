CREATE SCHEMA "dealflow";
--> statement-breakpoint
CREATE TABLE "dealflow"."auth_tokens" (
	"hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dealflow"."members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "member_workspace_identity" UNIQUE("workspace_id","id"),
	CONSTRAINT "valid_member_role" CHECK ("dealflow"."members"."role" in ('admin','member'))
);
--> statement-breakpoint
ALTER TABLE "dealflow"."members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dealflow"."rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" text DEFAULT '1' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dealflow"."sessions" (
	"hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"csrf" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dealflow"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "dealflow"."workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "dealflow"."workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dealflow"."audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dealflow"."audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dealflow"."invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "valid_invite_role" CHECK ("dealflow"."invitations"."role" in ('admin','member')),
	CONSTRAINT "valid_invite_status" CHECK ("dealflow"."invitations"."status" in ('pending','used','revoked'))
);
--> statement-breakpoint
ALTER TABLE "dealflow"."invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dealflow"."records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"website" text DEFAULT '' NOT NULL,
	"industry" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"job_title" text DEFAULT '' NOT NULL,
	"company_id" uuid,
	"contact_id" uuid,
	"owner_id" uuid,
	"stage_id" uuid,
	"value" double precision DEFAULT 0 NOT NULL,
	"expected_close_date" date,
	"closed_at" timestamp with time zone,
	"position" double precision DEFAULT 1024 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "record_workspace_identity" UNIQUE("workspace_id","id"),
	CONSTRAINT "valid_record_kind" CHECK ("dealflow"."records"."kind" in ('companies','contacts','deals')),
	CONSTRAINT "valid_deal_value" CHECK ("dealflow"."records"."value" >= 0 and "dealflow"."records"."value" < 1000000000000)
);
--> statement-breakpoint
ALTER TABLE "dealflow"."records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dealflow"."stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"position" integer NOT NULL,
	"type" text DEFAULT 'open' NOT NULL,
	CONSTRAINT "stage_workspace_identity" UNIQUE("workspace_id","id"),
	CONSTRAINT "valid_stage_type" CHECK ("dealflow"."stages"."type" in ('open','won','lost'))
);
--> statement-breakpoint
ALTER TABLE "dealflow"."stages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dealflow"."auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "dealflow"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."members" ADD CONSTRAINT "members_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "dealflow"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."members" ADD CONSTRAINT "members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "dealflow"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "dealflow"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."audit" ADD CONSTRAINT "audit_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "dealflow"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."invitations" ADD CONSTRAINT "invitations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "dealflow"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."records" ADD CONSTRAINT "records_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "dealflow"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."records" ADD CONSTRAINT "record_company_tenant" FOREIGN KEY ("workspace_id","company_id") REFERENCES "dealflow"."records"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."records" ADD CONSTRAINT "record_contact_tenant" FOREIGN KEY ("workspace_id","contact_id") REFERENCES "dealflow"."records"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."records" ADD CONSTRAINT "record_owner_tenant" FOREIGN KEY ("workspace_id","owner_id") REFERENCES "dealflow"."members"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."records" ADD CONSTRAINT "record_stage_tenant" FOREIGN KEY ("workspace_id","stage_id") REFERENCES "dealflow"."stages"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dealflow"."stages" ADD CONSTRAINT "stages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "dealflow"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_user" ON "dealflow"."sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "records_workspace_kind" ON "dealflow"."records" USING btree ("workspace_id","kind");--> statement-breakpoint
CREATE INDEX "records_stage_position" ON "dealflow"."records" USING btree ("workspace_id","stage_id","position");--> statement-breakpoint
CREATE POLICY "member_isolation" ON "dealflow"."members" AS PERMISSIVE FOR ALL TO public USING ("dealflow"."members"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid OR "dealflow"."members"."id" = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK ("dealflow"."members"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "workspace_isolation" ON "dealflow"."workspaces" AS PERMISSIVE FOR ALL TO public USING ("dealflow"."workspaces"."id" = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK ("dealflow"."workspaces"."id" = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "audit_isolation" ON "dealflow"."audit" AS PERMISSIVE FOR ALL TO public USING ("dealflow"."audit"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK ("dealflow"."audit"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "invite_isolation" ON "dealflow"."invitations" AS PERMISSIVE FOR ALL TO public USING ("dealflow"."invitations"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid OR "dealflow"."invitations"."token_hash" = current_setting('app.invite_hash', true)) WITH CHECK ("dealflow"."invitations"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "record_isolation" ON "dealflow"."records" AS PERMISSIVE FOR ALL TO public USING ("dealflow"."records"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK ("dealflow"."records"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "stage_isolation" ON "dealflow"."stages" AS PERMISSIVE FOR ALL TO public USING ("dealflow"."stages"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK ("dealflow"."stages"."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);