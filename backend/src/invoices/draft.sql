SELECT EXISTS (
 SELECT 1 FROM invoices f
 JOIN partners p ON p.profile_id=f.profile_id AND p.id=f.customer_id
 JOIN audit_logs a ON a.profile_id=f.profile_id AND a.entity_id=f.id
   AND a.entity_type='invoices' AND a.action='POST invoices/drafts'
 WHERE f.profile_id=$1 AND f.id=$2 AND p.is_active AND p.role IN ('customer','both')
 AND f.due_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date
 AND NOT EXISTS (
 SELECT FROM invoice_lines l
 LEFT JOIN menu_items m ON m.profile_id=l.profile_id AND m.id=l.menu_item_id
 LEFT JOIN campaigns ca ON ca.profile_id=l.profile_id AND ca.id=l.campaign_id
 LEFT JOIN campaign_items ci ON ci.profile_id=l.profile_id AND ci.campaign_id=ca.id AND ci.menu_item_id=m.id
 WHERE l.profile_id=$1 AND l.invoice_id=$2 AND (
 m.is_available IS NOT TRUE OR m.selling_price_rp<>l.unit_price_rp
 OR m.price_version::text IS DISTINCT FROM (a.after_json->'price_versions'->>m.id)
 OR (l.discount_source='campaign' AND (ca.status IS DISTINCT FROM 'active'
 OR (now() AT TIME ZONE 'Asia/Jakarta')::date NOT BETWEEN ca.start_date AND ca.end_date
 OR ci.discount_amount_rp*l.qty IS DISTINCT FROM l.discount_amount_rp))
 )))
