CREATE TABLE desk_browser_sessions (
 id TEXT PRIMARY KEY, subject TEXT NOT NULL, email TEXT NOT NULL,
 sealed_refresh TEXT NOT NULL, refresh_after INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 lease TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX desk_browser_sessions_expiry ON desk_browser_sessions(expires_at);
--> statement-breakpoint
CREATE TABLE desk_jira_connections (
 product_id TEXT PRIMARY KEY REFERENCES desk_products(id) ON DELETE CASCADE,
 site TEXT NOT NULL, project TEXT NOT NULL, email TEXT NOT NULL, sealed_token TEXT NOT NULL,
 connected_at TEXT NOT NULL
);
