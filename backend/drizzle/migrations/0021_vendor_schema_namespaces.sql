-- Reserve these names in vendor databases. Supabase services use the project database.
CREATE SCHEMA IF NOT EXISTS "auth";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "extensions";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "graphql";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "graphql_public";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "pgbouncer";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "realtime";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "storage";
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS "vault";
