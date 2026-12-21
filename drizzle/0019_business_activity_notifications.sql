CREATE TABLE tc_activity_events (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 kind TEXT NOT NULL CHECK(kind IN ('invoice','device_unlinked')),
 order_id TEXT REFERENCES tc_orders(id),
 label TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL
);
CREATE TABLE tc_push_activity_deliveries (
 event_id TEXT NOT NULL REFERENCES tc_activity_events(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL REFERENCES tc_push_subscriptions(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 next_at INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(event_id,subscription_id)
);
CREATE INDEX tc_push_activity_deliveries_due ON tc_push_activity_deliveries(state,next_at);
