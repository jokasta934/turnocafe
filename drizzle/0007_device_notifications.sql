CREATE TABLE tc_push_device_deliveries (
 device_id TEXT NOT NULL REFERENCES tc_devices(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL REFERENCES tc_push_subscriptions(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 next_at INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(device_id,subscription_id)
);
--> statement-breakpoint
CREATE INDEX tc_push_device_deliveries_due ON tc_push_device_deliveries(state,next_at);
