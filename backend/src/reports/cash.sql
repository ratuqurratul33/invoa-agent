WITH period AS (
 SELECT $2::text::date AS first_day, $3::text::date AS last_day
), accounts AS (
 SELECT * FROM cash_accounts WHERE profile_id=$1 AND ($4::text IS NULL OR id=$4)
), ledger AS (
 SELECT m.id,m.cash_account_id AS account_id,a.name AS account_name,
 (m.occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS date,m.occurred_at AS created_at,
 m.direction,m.amount_rp,coalesce(m.notes,m.source_type) AS label,
 m.source_type,m.source_channel AS source,m.source_id AS ref_id
 FROM accounts a JOIN cash_movements m ON (m.profile_id,m.cash_account_id)=(a.profile_id,a.id)
 CROSS JOIN period WHERE m.source_type<>'opening_balance'
 AND m.occurred_at < ((last_day+1)::timestamp AT TIME ZONE 'Asia/Jakarta')
), totals AS (
 SELECT coalesce((SELECT sum(opening_balance_rp) FROM accounts,period WHERE opening_balance_date<=first_day),0)
 + coalesce(sum(CASE WHEN direction='in' THEN amount_rp ELSE -amount_rp END) FILTER(WHERE date<first_day),0) AS opening,
 coalesce((SELECT sum(opening_balance_rp) FROM accounts,period
 WHERE opening_balance_date>first_day AND opening_balance_date<=last_day),0) AS added,
 coalesce(sum(amount_rp) FILTER(WHERE date>=first_day AND direction='in'),0) AS incoming,
 coalesce(sum(amount_rp) FILTER(WHERE date>=first_day AND direction='out'),0) AS outgoing,
 coalesce(jsonb_agg(to_jsonb(l) ORDER BY created_at DESC,id) FILTER(WHERE date>=first_day),'[]') AS items
 FROM ledger l CROSS JOIN period
)
SELECT jsonb_build_object('business_name',b.name,'start_date',first_day,'end_date',last_day,
 'account_name',CASE WHEN $4::text IS NULL THEN 'Semua akun' ELSE (SELECT name FROM accounts) END,
 'updated_at',to_char(now() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD"T"HH24:MI:SS')||'+07:00',
 'opening_balance_rp',opening,'new_account_balance_rp',added,'cash_in_rp',incoming,'cash_out_rp',outgoing,
 'net_cash_flow_rp',incoming-outgoing,'closing_balance_rp',opening+added+incoming-outgoing,'items',items)
FROM totals CROSS JOIN period CROSS JOIN business_profiles b
WHERE b.id=$1 AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM accounts))
