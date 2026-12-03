-- Apply to the isolated workflow database before enabling payment management.
CREATE TABLE payment_audit (
  id TEXT PRIMARY KEY NOT NULL,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  changed_at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('created','updated')),
  before_json TEXT,
  after_json TEXT NOT NULL
);
CREATE INDEX payment_audit_by_payment ON payment_audit(payment_id, changed_at);
