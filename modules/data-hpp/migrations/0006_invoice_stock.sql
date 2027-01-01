-- ADR-0001. Existing issued invoices still require recorded issue movements to reverse.
ALTER TABLE invoices ADD COLUMN delivered_at TIMESTAMPTZ,
    ADD CONSTRAINT invoices_delivery_status CHECK (delivered_at IS NULL OR status IN ('unpaid', 'paid'));

-- Call inside the backend invoice transaction, after authorization and replay lookup.
-- p_usage is server-computed usage summed by ingredient ID in base units, never HTTP input.
CREATE FUNCTION apply_invoice_stock(
    p_profile TEXT, p_invoice TEXT, p_action TEXT, p_usage JSONB DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE
    current_invoice public.invoices%ROWTYPE;
    movement_type TEXT;
    entry RECORD;
    delta NUMERIC;
BEGIN
    SELECT * INTO current_invoice FROM public.invoices
    WHERE profile_id = p_profile AND id = p_invoice FOR UPDATE;

    IF NOT FOUND OR current_invoice.is_historical OR current_invoice.delivered_at IS NOT NULL THEN
        RAISE EXCEPTION 'Invoice unavailable for stock transition' USING ERRCODE = '23514';
    END IF;

    IF p_action = 'issue' AND current_invoice.status = 'draft' THEN
        IF jsonb_typeof(p_usage) IS DISTINCT FROM 'object' OR p_usage = '{}' THEN
            RAISE EXCEPTION 'Ingredient usage required' USING ERRCODE = '23514';
        END IF;
        movement_type := 'invoice_issue';
    ELSIF p_action = 'cancel' AND p_usage IS NULL AND current_invoice.status IN ('draft','unpaid') THEN
        IF current_invoice.status = 'unpaid' THEN
            -- Restore actual usage even if recipes have changed since issuance.
            SELECT jsonb_object_agg(ingredient_id, -qty_delta_base) INTO p_usage
            FROM public.stock_movements
            WHERE profile_id = p_profile AND source_id = p_invoice AND source_type = 'invoice_issue';
            IF p_usage IS NULL THEN
                RAISE EXCEPTION 'Missing original stock movements' USING ERRCODE = '23514';
            END IF;
            movement_type := 'invoice_cancel_restore';
        END IF;
    ELSE
        RAISE EXCEPTION 'Invalid invoice transition' USING ERRCODE = '23514';
    END IF;

    -- Lock shared ingredients in a stable order. A failed update rolls back the whole call.
    FOR entry IN SELECT key, value FROM jsonb_each(p_usage) ORDER BY key LOOP
        IF jsonb_typeof(entry.value) <> 'number' THEN
            RAISE EXCEPTION 'Expected numeric stock usage' USING ERRCODE = '23514';
        END IF;
        delta := entry.value::numeric;
        IF delta <= 0 OR delta <> round(delta, 3) THEN
            RAISE EXCEPTION 'Invalid base quantity' USING ERRCODE = '23514';
        END IF;
        IF p_action = 'issue' THEN
            delta := -delta;
        END IF;
        UPDATE public.ingredients SET stock_base = stock_base + delta, updated_at = now()
        WHERE profile_id = p_profile AND id = entry.key AND stock_base + delta >= 0;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Ingredient unavailable or insufficient stock' USING ERRCODE = '23514';
        END IF;
        INSERT INTO public.stock_movements
            (id, profile_id, ingredient_id, source_type, source_id, qty_delta_base)
        VALUES (gen_random_uuid()::text, p_profile, entry.key, movement_type, p_invoice, delta);
    END LOOP;

    UPDATE public.invoices
    SET status = CASE WHEN p_action = 'issue' THEN 'unpaid' ELSE 'cancelled' END, updated_at = now()
    WHERE profile_id = p_profile AND id = p_invoice;
END;
$$;
