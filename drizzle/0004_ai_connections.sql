CREATE TABLE desk_ai_connections (
 id TEXT PRIMARY KEY,
 product_id TEXT NOT NULL REFERENCES desk_products(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 provider TEXT NOT NULL CHECK(provider IN ('ChatGPT','Codex','Claude','Other MCP client')),
 email TEXT NOT NULL,
 can_update INTEGER NOT NULL CHECK(can_update IN (0,1)),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 last_used_at TEXT,
 UNIQUE(product_id,name)
);
--> statement-breakpoint
CREATE INDEX desk_ai_connections_account ON desk_ai_connections(product_id,email,enabled);
