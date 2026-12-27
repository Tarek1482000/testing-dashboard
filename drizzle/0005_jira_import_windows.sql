ALTER TABLE desk_jira_imports ADD COLUMN started_at TEXT;
--> statement-breakpoint
ALTER TABLE desk_jira_imports ADD COLUMN completed_watermark TEXT;
--> statement-breakpoint
ALTER TABLE desk_jira_imports ADD COLUMN changed_since TEXT;
--> statement-breakpoint
ALTER TABLE desk_jira_imports ADD COLUMN last_issue_key TEXT;
--> statement-breakpoint
ALTER TABLE desk_jira_imports ADD COLUMN added INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE desk_jira_imports ADD COLUMN page_size INTEGER NOT NULL DEFAULT 50;
--> statement-breakpoint
ALTER TABLE desk_jira_imports ADD COLUMN query_after_key TEXT;
