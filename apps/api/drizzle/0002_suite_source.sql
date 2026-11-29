ALTER TABLE "suites" ALTER COLUMN "source_path" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "suites" ADD COLUMN "source" text DEFAULT 'file' NOT NULL;