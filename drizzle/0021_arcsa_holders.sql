CREATE TABLE tc_arcsa_holders (
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 entrepreneur TEXT NOT NULL,
 canton TEXT NOT NULL,
 data_json TEXT NOT NULL DEFAULT '{}',
 version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(business_id,entrepreneur,canton)
);
