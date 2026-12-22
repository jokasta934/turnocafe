CREATE TABLE tc_order_reminders (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 order_id TEXT NOT NULL REFERENCES tc_orders(id) ON DELETE CASCADE,
 created_at INTEGER NOT NULL
);
CREATE INDEX tc_order_reminders_recent ON tc_order_reminders(business_id,order_id,created_at);
CREATE TABLE tc_push_reminder_deliveries (
 event_id TEXT NOT NULL REFERENCES tc_order_reminders(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL REFERENCES tc_push_subscriptions(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 next_at INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(event_id,subscription_id)
);
CREATE INDEX tc_push_reminder_deliveries_due ON tc_push_reminder_deliveries(state,next_at);
