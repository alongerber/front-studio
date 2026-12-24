-- Single, parameterized import for the two verified live flights only.
-- Supply the refreshed cumulative Ads Manager figures as one JSON parameter.
-- Never start a flight, change delivery, mark the API healthy, or replace a newer report.
WITH input AS (
  SELECT $1::jsonb AS data
), source AS (
  SELECT data,(data->>'observed_at')::timestamptz AS observed
  FROM input
  WHERE data->>'account_id'='2099510930803463' AND data->>'currency'='ILS'
    AND data->>'time_zone'='Asia/Jerusalem'
    AND data->>'observed_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?Z$'
    AND data->>'total_ils' ~ '^[0-9]{1,10}[.][0-9]{2}$'
    AND data->>'total_impressions' ~ '^[0-9]{1,12}$'
    AND (SELECT count(*) FROM jsonb_object_keys(data->'campaigns'))=2
    AND (SELECT count(*) FROM jsonb_object_keys(data->'ads'))=4
), lease AS MATERIALIZED (
  SELECT environment,experiment FROM noa_meta_sync
  WHERE environment='production' AND experiment='noa-20261224'
    AND state IN ('access_required','meta_error','sync_error','incomplete')
  FOR UPDATE
), expected(campaign,channel,ad,arm) AS (VALUES
  ('120253770359450391','wa_ad','120253770359440391','wa_ad_a'),
  ('120253770359450391','wa_ad','120253770446600391','wa_ad_b'),
  ('120253770514270391','site_ad','120253770514260391','site_ad_a'),
  ('120253770514270391','site_ad','120253770540820391','site_ad_b')
), locked AS MATERIALIZED (
  SELECT e.*,f.environment,s.observed,s.data->'ads'->e.ad AS item,
    s.data->'campaigns'->>e.campaign AS total_ils,
    f.spend_ils AS old_total,a.spend_ils AS old_spend,f.impressions AS old_views
  FROM expected e
  JOIN noa_media_flights f USING (campaign,channel)
  JOIN lease l ON l.environment=f.environment AND l.experiment=f.experiment
  JOIN noa_campaign_ads a ON a.environment=f.environment AND a.campaign=f.campaign
    AND a.ad=e.ad AND a.arm=e.arm
  CROSS JOIN source s
  WHERE NOT f.is_test AND NOT a.qa AND f.delivery='ACTIVE'
    AND (SELECT count(*) FROM noa_campaign_ads x WHERE x.environment=f.environment AND x.campaign=e.campaign)=2
    AND s.observed BETWEEN now()-interval '15 minutes' AND now()
    AND s.observed>f.starts_at AND s.observed<f.ends_at
    AND s.data->>'since'=to_char(f.starts_at AT TIME ZONE 'Asia/Jerusalem','YYYY-MM-DD')
    AND s.data->>'through'=to_char(s.observed AT TIME ZONE 'Asia/Jerusalem','YYYY-MM-DD')
    AND f.metrics_at<s.observed AND f.checked_at<=s.observed AND a.metrics_at=f.metrics_at
  ORDER BY f.campaign,a.ad FOR UPDATE OF f,a
), valid AS (
  SELECT *, (item->>'spend_ils')::numeric AS spend, (item->>'impressions')::bigint AS views
  FROM locked
  WHERE item->>'campaign'=campaign AND item->>'spend_ils' ~ '^[0-9]{1,10}[.][0-9]{2}$'
    AND item->>'impressions' ~ '^[0-9]{1,12}$' AND total_ils ~ '^[0-9]{1,10}[.][0-9]{2}$'
    AND (item->>'spend_ils')::numeric>=coalesce(old_spend,0)
), totals AS (
  SELECT environment,campaign,observed,sum(spend) AS spend,sum(views) AS views
  FROM valid GROUP BY environment,campaign,observed
  HAVING count(*)=2 AND sum(spend)=max(total_ils::numeric)
     AND sum(spend)>=coalesce(max(old_total),0) AND sum(views)>=coalesce(max(old_views),0)
), verified AS (
  SELECT s.* FROM source s WHERE (SELECT count(*) FROM totals)=2
    AND (SELECT sum(spend) FROM totals)=(s.data->>'total_ils')::numeric
    AND (SELECT sum(views) FROM totals)=(s.data->>'total_impressions')::bigint
), updated AS (
  UPDATE noa_media_flights f SET spend_ils=t.spend,impressions=t.views,
    metrics_at=t.observed,checked_at=now()
  FROM totals t CROSS JOIN verified v
  WHERE f.environment=t.environment AND f.campaign=t.campaign
  RETURNING f.environment,f.campaign
), saved AS (
  UPDATE noa_campaign_ads a SET spend_ils=v.spend,metrics_at=v.observed
  FROM valid v JOIN updated u USING(environment,campaign)
  WHERE a.environment=v.environment AND a.campaign=v.campaign AND a.ad=v.ad
  RETURNING a.ad,a.spend_ils
)
UPDATE noa_meta_sync m SET reports=jsonb_set(m.reports,'{ads_manager}',
    v.data || jsonb_build_object('source','ads_manager','checked_at',now(),'activation_resolution','minute'))
FROM verified v JOIN lease l ON true
WHERE m.environment=l.environment AND m.experiment=l.experiment AND (SELECT count(*) FROM saved)=4
RETURNING m.state AS api_state,v.observed AS observed_at,(SELECT count(*) FROM saved) AS ad_count,
  (SELECT sum(spend_ils) FROM saved) AS spend_ils;
