CREATE TABLE tc_customers (
 number INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 name TEXT NOT NULL,
 phone TEXT NOT NULL DEFAULT '',
 match_key TEXT NOT NULL,
 preferences TEXT NOT NULL DEFAULT '',
 defaults_json TEXT NOT NULL DEFAULT '{}',
 version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(business_id, match_key)
);
--> statement-breakpoint
CREATE INDEX tc_customers_business ON tc_customers(business_id, name);
