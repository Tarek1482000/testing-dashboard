CREATE TABLE desk_jira_imports (
 product_id TEXT PRIMARY KEY REFERENCES desk_products(id) ON DELETE CASCADE,
 connection_version TEXT NOT NULL,
 revision TEXT NOT NULL,
 cursor TEXT,
 scanned INTEGER NOT NULL DEFAULT 0,
 complete INTEGER NOT NULL DEFAULT 0 CHECK(complete IN (0,1)),
 updated_at TEXT NOT NULL
);
