CREATE TABLE tc_suppliers (
 number INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 name TEXT NOT NULL,
 branch TEXT NOT NULL DEFAULT '',
 phone TEXT NOT NULL DEFAULT '',
 address TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '',
 match_key TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 last_no_order_at TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(business_id,match_key)
);
CREATE INDEX tc_suppliers_business ON tc_suppliers(business_id,number);
