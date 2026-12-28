ALTER TABLE tc_push_subscriptions ADD COLUMN language TEXT NOT NULL DEFAULT 'es' CHECK (language IN ('es','en'));
