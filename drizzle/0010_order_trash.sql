ALTER TABLE tc_orders ADD COLUMN deleted_at TEXT;
--> statement-breakpoint
CREATE INDEX tc_orders_visible ON tc_orders(business_id,deleted_at,number);
