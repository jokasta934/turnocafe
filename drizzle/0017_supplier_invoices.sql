CREATE TABLE tc_supplier_invoices (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 order_id TEXT NOT NULL REFERENCES tc_orders(id),
 filename TEXT NOT NULL,
 media_type TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size > 0 AND size <= 5242880),
 created_at TEXT NOT NULL
);
CREATE INDEX tc_supplier_invoice_order ON tc_supplier_invoices(business_id,order_id,created_at);
CREATE TABLE tc_supplier_invoice_chunks (
 invoice_id TEXT NOT NULL REFERENCES tc_supplier_invoices(id) ON DELETE CASCADE,
 position INTEGER NOT NULL,
 data BLOB NOT NULL,
 PRIMARY KEY(invoice_id,position)
);
