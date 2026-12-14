CREATE TABLE tc_businesses (
 id TEXT PRIMARY KEY NOT NULL,
 owner_id TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 owner_name TEXT NOT NULL DEFAULT '',
 receipt_details TEXT NOT NULL DEFAULT '',
 next_number INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE tc_orders (
 id TEXT PRIMARY KEY NOT NULL,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 number INTEGER NOT NULL,
 payload TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 version INTEGER NOT NULL DEFAULT 1,
 request_key TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 ready_at TEXT,
 delivered_at TEXT,
 UNIQUE(business_id, number),
 UNIQUE(business_id, request_key)
);
--> statement-breakpoint
CREATE INDEX tc_orders_business ON tc_orders(business_id, number);
--> statement-breakpoint
CREATE TABLE tc_rate_limits (
 owner_id TEXT PRIMARY KEY NOT NULL,
 bucket INTEGER NOT NULL,
 hits INTEGER NOT NULL
);
