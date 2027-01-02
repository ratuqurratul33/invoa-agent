-- One row per transaction, even when a purchase has multiple ingredients.
SELECT jsonb_strip_nulls(to_jsonb(t) - 'created_at') FROM (
 SELECT id, 'operational' AS kind, title, expense_date AS date, amount_rp,
        cash_account_id AS account_id, source_channel AS source, is_historical,
        NULL::text AS supplier_id, NULL::text AS ingredient_id, NULL::numeric AS qty_base, NULL::text AS receipt_number, created_at
 FROM expenses WHERE profile_id=$1
 UNION ALL
 SELECT p.id, 'purchase', CASE WHEN p.source_channel='ocr' THEN 'Pembelian bahan (OCR)' ELSE coalesce(nullif(trim(p.notes),''),'Pembelian bahan') END,
        p.purchase_date, p.total_rp, p.cash_account_id, p.source_channel, p.is_historical,
        p.supplier_id, l.ingredient_id, l.qty_base, coalesce(p.receipt_number,CASE WHEN p.source_channel='ocr' THEN p.notes END), p.created_at
 FROM purchases p LEFT JOIN LATERAL (
   SELECT min(ingredient_id) AS ingredient_id, sum(qty_base) AS qty_base
   FROM purchase_lines WHERE profile_id=p.profile_id AND purchase_id=p.id
   HAVING count(DISTINCT ingredient_id)=1
 ) l ON true WHERE p.profile_id=$1
) t ORDER BY date DESC, created_at DESC, id
