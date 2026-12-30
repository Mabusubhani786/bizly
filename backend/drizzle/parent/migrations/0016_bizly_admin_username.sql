ALTER TABLE public."user" ALTER COLUMN "user_name" SET DEFAULT 'bizly';
--> statement-breakpoint
UPDATE public."user" SET "user_name" = 'bizly'
WHERE "role_code" = 'SUPER_ADMIN' AND "user_name" IS DISTINCT FROM 'bizly';
