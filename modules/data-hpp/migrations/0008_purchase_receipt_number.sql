-- Scope receipt uniqueness per profile and supplier so different suppliers may share a receipt number.
ALTER TABLE purchases
    ADD COLUMN receipt_number TEXT CHECK (
        receipt_number IS NULL
        OR (
            btrim(receipt_number) <> ''
            AND octet_length(receipt_number) <= 64
            AND receipt_number !~ '[[:cntrl:]]'
        )
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchases_profile_supplier_receipt_norm
    ON purchases (profile_id, supplier_id, LOWER(BTRIM(receipt_number)))
    WHERE supplier_id IS NOT NULL AND receipt_number IS NOT NULL;
