CREATE TABLE tc_order_events (
 id TEXT PRIMARY KEY,
 order_id TEXT NOT NULL REFERENCES tc_orders(id) ON DELETE CASCADE,
 order_version INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('progress','ready','delivered')),
 created_at TEXT NOT NULL,
 UNIQUE(order_id,order_version)
);
--> statement-breakpoint
CREATE TABLE tc_push_order_event_deliveries (
 event_id TEXT NOT NULL REFERENCES tc_order_events(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL REFERENCES tc_push_subscriptions(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 next_at INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(event_id,subscription_id)
);
--> statement-breakpoint
CREATE INDEX tc_push_order_event_deliveries_due ON tc_push_order_event_deliveries(state,next_at);
