CREATE TABLE tc_arcsa_attachments (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES tc_businesses(id),
 record_id TEXT NOT NULL REFERENCES tc_arcsa_records(id),
 filename TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 size INTEGER NOT NULL CHECK(size > 0 AND size <= 5242880),
 created_at TEXT NOT NULL
);
CREATE INDEX tc_arcsa_attachment_record ON tc_arcsa_attachments(business_id,record_id,created_at);
CREATE TABLE tc_arcsa_attachment_chunks (
 attachment_id TEXT NOT NULL REFERENCES tc_arcsa_attachments(id) ON DELETE CASCADE,
 position INTEGER NOT NULL,
 data BLOB NOT NULL,
 PRIMARY KEY(attachment_id,position)
);
