WITH period AS (
 SELECT $2::text::date AS first_day, $3::text::date AS last_day,
        (now() AT TIME ZONE 'Asia/Jakarta')::date AS today
), ledger AS (
 SELECT (occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS day,
        sum(CASE WHEN direction='in' THEN amount_rp ELSE 0 END) AS incoming,
        sum(CASE WHEN direction='out' THEN amount_rp ELSE 0 END) AS outgoing
 FROM cash_movements, period
 WHERE profile_id=$1 AND source_type <> 'opening_balance'
 AND occurred_at >= (least(first_day,last_day-6)::timestamp AT TIME ZONE 'Asia/Jakarta')
 AND occurred_at < ((last_day+1)::timestamp AT TIME ZONE 'Asia/Jakarta')
 GROUP BY 1
), spending AS (
 SELECT amount_rp FROM expenses,period WHERE profile_id=$1 AND NOT is_historical
 AND expense_date BETWEEN first_day AND last_day
 UNION ALL
 SELECT total_rp FROM purchases,period WHERE profile_id=$1 AND NOT is_historical
 AND purchase_date BETWEEN first_day AND last_day
)
SELECT jsonb_build_object(
 'start_date',first_day,'end_date',last_day,'updated_at',now(),
 'total_cash_rp',(SELECT coalesce(sum(balance_rp),0) FROM cash_accounts WHERE profile_id=$1),
 'received_revenue_rp',(SELECT coalesce(sum(amount_rp),0) FROM payments WHERE profile_id=$1
 AND paid_at >= (first_day::timestamp AT TIME ZONE 'Asia/Jakarta')
 AND paid_at < ((last_day+1)::timestamp AT TIME ZONE 'Asia/Jakarta')),
 'total_expenses_rp',(SELECT coalesce(sum(amount_rp),0) FROM spending),
 'expense_count',(SELECT count(*) FROM spending),
 'net_cash_flow_rp',(SELECT coalesce(sum(incoming-outgoing),0) FROM ledger WHERE day>=first_day),
 'invoices',(SELECT jsonb_build_object(
 'paid',count(*) FILTER(WHERE status='paid'), 'draft',count(*) FILTER(WHERE status='draft'),
 'cancelled',count(*) FILTER(WHERE status='cancelled'), 'unpaid',count(*) FILTER(WHERE status='unpaid'),
 'overdue',count(*) FILTER(WHERE status='unpaid' AND due_date<today),
 'outstanding_rp',coalesce(sum(total_rp) FILTER(WHERE status='unpaid'),0))
 FROM invoices WHERE profile_id=$1),
 'cash_flow',(SELECT jsonb_agg(jsonb_build_object('date',last_day-n,
 'cash_in_rp',coalesce(incoming,0),'cash_out_rp',coalesce(outgoing,0)) ORDER BY n DESC)
 FROM generate_series(0,6) n LEFT JOIN ledger ON day=last_day-n)
) FROM period
