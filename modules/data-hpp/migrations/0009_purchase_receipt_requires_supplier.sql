-- Enforce at the database level that a purchase receipt number must be scoped to a supplier.
ALTER TABLE purchases
    ADD CONSTRAINT purchases_receipt_requires_supplier
    CHECK (receipt_number IS NULL OR supplier_id IS NOT NULL);
