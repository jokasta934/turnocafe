CREATE TABLE tc_customer_events (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 customer_count INTEGER NOT NULL CHECK(customer_count > 0),
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE tc_push_customer_deliveries (
 event_id TEXT NOT NULL REFERENCES tc_customer_events(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL REFERENCES tc_push_subscriptions(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 next_at INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(event_id,subscription_id)
);
--> statement-breakpoint
CREATE INDEX tc_push_customer_deliveries_due ON tc_push_customer_deliveries(state,next_at);
