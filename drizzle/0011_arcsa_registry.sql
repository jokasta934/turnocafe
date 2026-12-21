CREATE TABLE tc_arcsa_records (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 entrepreneur TEXT NOT NULL,
 canton TEXT NOT NULL,
 product TEXT NOT NULL,
 notification_type TEXT NOT NULL CHECK(notification_type IN ('Alimento procesado','Cosmético')),
 notes TEXT NOT NULL DEFAULT '',
 version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(business_id,entrepreneur,canton,product)
);
CREATE INDEX tc_arcsa_business ON tc_arcsa_records(business_id,entrepreneur);
