-- Match the successful confirmation lookup in PostgresImportStore::begin.
CREATE INDEX IF NOT EXISTS idx_audit_confirmation_replay
    ON audit_logs (profile_id, source_channel, trace_id)
    WHERE outcome = 'success'
      AND action IN ('confirm_csv_import', 'confirm_ocr_purchase');
