CREATE TABLE tc_push_subscriptions (
 id TEXT PRIMARY KEY NOT NULL,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 owner_id TEXT NOT NULL,
 endpoint TEXT NOT NULL UNIQUE,
 p256dh TEXT NOT NULL,
 auth TEXT NOT NULL,
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX tc_push_subscriptions_owner ON tc_push_subscriptions(business_id,owner_id);
--> statement-breakpoint
CREATE TABLE tc_push_deliveries (
 order_id TEXT NOT NULL REFERENCES tc_orders(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL REFERENCES tc_push_subscriptions(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 next_at INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(order_id,subscription_id)
);
--> statement-breakpoint
CREATE INDEX tc_push_deliveries_due ON tc_push_deliveries(state,next_at);
