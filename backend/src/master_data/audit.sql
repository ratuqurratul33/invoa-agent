-- Do not expose before/after payloads, reasons, tokens, or trace identifiers.
WITH visible AS (
 SELECT a.id, coalesce(u.display_name,'Sistem') AS actor, a.source_channel AS source,
        a.action, a.entity_type || ' · ' || a.outcome AS detail, a.created_at
 FROM audit_logs a
 JOIN business_profiles b ON b.id=a.profile_id
 LEFT JOIN users u ON u.id=a.actor_user_id AND u.id=b.owner_user_id
 WHERE a.profile_id=$1 AND ($4::text IS NULL OR a.action=$4)
 AND ($2::text IS NULL OR a.created_at>=($2::text::date::timestamp AT TIME ZONE 'Asia/Jakarta'))
 AND ($3::text IS NULL OR a.created_at<(($3::text::date+1)::timestamp AT TIME ZONE 'Asia/Jakarta'))
), batch AS (
 SELECT * FROM visible ORDER BY created_at DESC,id DESC LIMIT $6::bigint OFFSET (($5::bigint-1)*$6::bigint)
)
SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(batch) ORDER BY created_at DESC,id DESC) FROM batch),'[]'),
 'page',$5,'limit',$6,'total_items',count(*),'total_pages',(count(*)+$6-1)/$6) FROM visible
