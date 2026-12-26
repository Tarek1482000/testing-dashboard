CREATE TABLE desk_knowledge_policy (
 product_id TEXT PRIMARY KEY REFERENCES desk_products(id) ON DELETE CASCADE,
 revision TEXT NOT NULL,
 interval_enabled INTEGER NOT NULL CHECK(interval_enabled IN (0,1)),
 feature_enabled INTEGER NOT NULL CHECK(feature_enabled IN (0,1)),
 assistant_email TEXT NOT NULL DEFAULT '',
 feature_cursor INTEGER NOT NULL DEFAULT 0,
 last_sync_at TEXT,
 requested INTEGER NOT NULL DEFAULT 0 CHECK(requested IN (0,1))
);
--> statement-breakpoint
CREATE TABLE desk_knowledge_versions (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 product_id TEXT NOT NULL REFERENCES desk_products(id) ON DELETE CASCADE,
 content TEXT NOT NULL,
 sources TEXT NOT NULL,
 reason TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('manual','import','assistant')),
 actor_id TEXT NOT NULL,
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX desk_knowledge_versions_product ON desk_knowledge_versions(product_id,seq DESC);
--> statement-breakpoint
CREATE TABLE desk_knowledge_features (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 product_id TEXT NOT NULL REFERENCES desk_products(id) ON DELETE CASCADE,
 record_id TEXT NOT NULL,
 title TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(product_id,record_id)
);
--> statement-breakpoint
CREATE INDEX desk_knowledge_events_product ON desk_knowledge_features(product_id,seq DESC);
