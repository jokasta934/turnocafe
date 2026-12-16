CREATE TABLE tc_owner_accounts (
 email TEXT PRIMARY KEY NOT NULL,
 account_id TEXT NOT NULL UNIQUE,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 created_at TEXT NOT NULL
);
