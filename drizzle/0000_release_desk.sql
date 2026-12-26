CREATE TABLE desk_workspaces (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL, owner_email TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE desk_members (
 workspace_id TEXT NOT NULL REFERENCES desk_workspaces(id) ON DELETE CASCADE,
 email TEXT NOT NULL, PRIMARY KEY (workspace_id,email)
);
--> statement-breakpoint
CREATE TABLE desk_products (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES desk_workspaces(id) ON DELETE CASCADE,
 name TEXT NOT NULL, jira_site TEXT NOT NULL DEFAULT '', jira_project TEXT NOT NULL DEFAULT '',
 UNIQUE(workspace_id,name)
);
--> statement-breakpoint
CREATE TABLE desk_records (
 id TEXT NOT NULL, product_id TEXT NOT NULL REFERENCES desk_products(id) ON DELETE CASCADE,
 revision TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY (product_id,id)
);
--> statement-breakpoint
CREATE INDEX desk_product_workspaces ON desk_products(workspace_id);
