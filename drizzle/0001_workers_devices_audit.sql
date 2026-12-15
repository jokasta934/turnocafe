ALTER TABLE tc_orders ADD COLUMN request_hash TEXT;
--> statement-breakpoint
CREATE TABLE tc_members (
 id TEXT PRIMARY KEY NOT NULL,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 email TEXT NOT NULL UNIQUE,
 user_id TEXT UNIQUE,
 role TEXT NOT NULL CHECK (role IN ('reception', 'production', 'display')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX tc_members_business ON tc_members(business_id);
--> statement-breakpoint
CREATE TABLE tc_devices (
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 first_seen TEXT NOT NULL,
 last_seen TEXT NOT NULL,
 revoked_at TEXT,
 PRIMARY KEY (business_id, id)
);
--> statement-breakpoint
CREATE TABLE tc_audit_log (
 id TEXT PRIMARY KEY NOT NULL,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 actor_id TEXT NOT NULL,
 role TEXT NOT NULL,
 device_id TEXT,
 action TEXT NOT NULL,
 target_id TEXT,
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX tc_audit_business ON tc_audit_log(business_id, created_at);
--> statement-breakpoint
CREATE TABLE tc_order_ops (
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 request_key TEXT NOT NULL,
 order_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY (business_id, request_key)
);
