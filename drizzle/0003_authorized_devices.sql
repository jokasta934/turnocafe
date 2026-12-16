CREATE TABLE tc_device_codes (
 code_hash TEXT PRIMARY KEY NOT NULL,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 label TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 claimed INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE tc_devices (
 id TEXT PRIMARY KEY NOT NULL,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 label TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 expires_at INTEGER NOT NULL,
 revoked INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX tc_devices_business ON tc_devices(business_id);
