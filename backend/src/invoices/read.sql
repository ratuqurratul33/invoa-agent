WITH filtered AS (
 SELECT f.*,p.name AS customer_name,p.phone AS customer_phone,p.address AS customer_address,
 b.name AS business_name,b.business_phone,b.address AS business_address,
 pay.id AS payment_id,pay.payment_method,pay.paid_at,pay.cash_account_id,acc.name AS account_name,
 r.id AS receipt_id,r.receipt_number
 FROM invoices f JOIN partners p ON p.profile_id=f.profile_id AND p.id=f.customer_id
 JOIN business_profiles b ON b.id=f.profile_id
 LEFT JOIN payments pay ON pay.profile_id=f.profile_id AND pay.invoice_id=f.id
 LEFT JOIN cash_accounts acc ON acc.profile_id=f.profile_id AND acc.id=pay.cash_account_id
 LEFT JOIN receipts r ON r.profile_id=pay.profile_id AND r.payment_id=pay.id
 WHERE f.profile_id=$1 AND ($2::text IS NULL OR f.status=$2)
 AND ($3::text IS NULL OR strpos(lower(f.invoice_number),lower($3))>0 OR strpos(lower(p.name),lower($3))>0)
 AND ($4::text IS NULL OR f.id=$4) AND ($5::text IS NULL OR (r.id=$5 AND f.status='paid'))
), page AS (
 SELECT * FROM filtered ORDER BY created_at DESC,id DESC LIMIT $6 OFFSET $7
)
SELECT jsonb_build_object('total_items',(SELECT count(*) FROM filtered),'items',coalesce(jsonb_agg(
 jsonb_strip_nulls(jsonb_build_object('id',f.id,'number',invoice_number,'date',issue_date,
 'due_date',coalesce(due_date,issue_date),'created_at',created_at,'delivered_at',delivered_at,
 'customer_id',customer_id,'customer_name',customer_name,'customer_phone',customer_phone,'customer_address',customer_address,
 'business_name',business_name,'business_phone',business_phone,'business_address',business_address,
 'status',status,'subtotal_rp',subtotal_rp,'tax_pct',tax_rate_pct,'tax_rp',tax_amount_rp,'discount_total_rp',discount_total_rp,
 'total_rp',total_rp,'is_historical',is_historical,'cash_account_id',cash_account_id,'account_name',account_name,
 'receipt_id',receipt_id,'receipt_number',receipt_number,'paid_at',paid_at,'paid_date',(paid_at AT TIME ZONE 'Asia/Jakarta')::date,
 'payment_method',payment_method,'lines',coalesce((SELECT jsonb_agg(jsonb_build_object(
 'menu_id',coalesce(l.menu_item_id,l.id),'name',l.item_name_snapshot,'qty',l.qty,'unit_price_rp',l.unit_price_rp,
 'discount_source',l.discount_source,'campaign_id',l.campaign_id,'discount_amount_rp',l.discount_amount_rp,
 'campaign_discount_rp',CASE WHEN l.discount_source='campaign' THEN round(l.discount_amount_rp/l.qty) ELSE 0 END,
 'manual_discount_rp',CASE WHEN l.discount_source='manual' THEN round(l.discount_amount_rp/l.qty) ELSE 0 END,
 'line_total_rp',l.line_total_rp) ORDER BY l.item_name_snapshot,l.id) FROM invoice_lines l
 WHERE l.profile_id=f.profile_id AND l.invoice_id=f.id),'[]')))
 ORDER BY created_at DESC,id DESC),'[]')) FROM page f
