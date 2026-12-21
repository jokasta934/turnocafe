ALTER TABLE tc_arcsa_attachments ADD COLUMN field_key TEXT NOT NULL DEFAULT 'name';
CREATE INDEX tc_arcsa_attachment_field ON tc_arcsa_attachments(business_id,record_id,field_key);
