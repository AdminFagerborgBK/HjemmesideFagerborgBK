CREATE OR REPLACE FUNCTION public.page_visit_stats(
  p_since timestamptz DEFAULT NULL,
  p_bucket text DEFAULT 'day'
)
RETURNS TABLE(period_start date, visitors bigint, views bigint, bot_views bigint)
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
           WHEN p_bucket = 'week'
             THEN date_trunc('week', v.created_at AT TIME ZONE 'Europe/Oslo')::date
           ELSE (v.created_at AT TIME ZONE 'Europe/Oslo')::date
         END AS period_start,
         COUNT(DISTINCT v.visitor_id) FILTER (WHERE NOT v.is_bot) AS visitors,
         COUNT(*) FILTER (WHERE NOT v.is_bot) AS views,
         COUNT(*) FILTER (WHERE v.is_bot) AS bot_views
  FROM public.page_visits v
  WHERE p_since IS NULL OR v.created_at >= p_since
  GROUP BY 1
  ORDER BY 1;
$$;

CREATE OR REPLACE FUNCTION public.page_visit_totals(p_since timestamptz DEFAULT NULL)
RETURNS TABLE(visitors bigint, views bigint, bot_visitors bigint, bot_views bigint)
LANGUAGE sql
STABLE
AS $$
  SELECT COUNT(DISTINCT v.visitor_id) FILTER (WHERE NOT v.is_bot),
         COUNT(*) FILTER (WHERE NOT v.is_bot),
         COUNT(DISTINCT v.visitor_id) FILTER (WHERE v.is_bot),
         COUNT(*) FILTER (WHERE v.is_bot)
  FROM public.page_visits v
  WHERE p_since IS NULL OR v.created_at >= p_since;
$$;

REVOKE ALL ON FUNCTION public.page_visit_stats(timestamptz, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.page_visit_totals(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.page_visit_stats(timestamptz, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.page_visit_totals(timestamptz) TO authenticated, service_role;