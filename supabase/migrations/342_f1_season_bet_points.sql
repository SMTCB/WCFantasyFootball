-- Formula 1 season bets get their points by themselves: 200 for the driver or team champion,
-- 100 for each of the other eight answers. Until now the points were put in by hand.
-- A result can be a tie, written as "Lance Stroll,Valtteri Bottas": either name is right.

CREATE OR REPLACE FUNCTION public.score_f1_season(p_season integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_person record;
BEGIN
  -- Two saves at the same moment wait for each other, so nobody gets two season rows.
  PERFORM pg_advisory_xact_lock(hashtext('score_f1_season'), p_season);

  FOR v_person IN
    SELECT b.user_id, SUM(q.pts)::int AS total, jsonb_object_agg(q.label, q.pts) AS breakdown
    FROM f1_bets_year b
    JOIN f1_year_results r ON r.season = b.season
    CROSS JOIN LATERAL (
      SELECT a.label,
             CASE WHEN a.pick <> '' AND a.pick IN (SELECT trim(x) FROM unnest(string_to_array(a.result, ',')) x)
                  THEN a.worth ELSE 0 END AS pts
      FROM (VALUES
        ('Driver Champion',       200, b.driver_champion,       r.driver_champion),
        ('Constructor Champion',  200, b.constructor_champion,  r.constructor_champion),
        ('Driver P2',             100, b.driver_p2,             r.driver_p2),
        ('Driver P3',             100, b.driver_p3,             r.driver_p3),
        ('Last Constructor',      100, b.last_constructor,      r.last_constructor),
        ('Fewest Finishers Race', 100, b.fewest_finishers_race, r.fewest_finishers_race),
        ('Most DNFs Driver',      100, b.most_dnfs_driver,      r.most_dnfs_driver),
        ('First Driver Replaced', 100, b.first_driver_replaced, r.first_driver_replaced),
        ('Most Poles',            100, b.most_poles,            r.most_poles),
        ('Most Podiums No Win',   100, b.most_podiums_no_win,   r.most_podiums_no_win)
      ) a(label, worth, pick, result)
    ) q
    WHERE b.season = p_season
    GROUP BY b.user_id
  LOOP
    UPDATE f1_scores s
    SET total_points = v_person.total, breakdown = v_person.breakdown, scored_at = now()
    WHERE s.user_id = v_person.user_id AND s.season = p_season AND s.score_type = 'year'
      AND s.is_override IS NOT TRUE
      AND (s.total_points, s.breakdown) IS DISTINCT FROM (v_person.total, v_person.breakdown);

    INSERT INTO f1_scores (user_id, season, score_type, total_points, breakdown)
    SELECT v_person.user_id, p_season, 'year', v_person.total, v_person.breakdown
    WHERE NOT EXISTS (
      SELECT 1 FROM f1_scores s
      WHERE s.user_id = v_person.user_id AND s.season = p_season AND s.score_type = 'year');
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.score_f1_season(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.score_f1_season(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.trg_score_f1_season() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM score_f1_season(NEW.season);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_score_f1_season() FROM PUBLIC, anon, authenticated;

-- Only once the bets are locked: until then people can still change their answers.
DROP TRIGGER IF EXISTS trg_score_f1_season ON public.f1_year_results;
CREATE TRIGGER trg_score_f1_season
  AFTER INSERT OR UPDATE ON public.f1_year_results
  FOR EACH ROW WHEN (NEW.is_bets_locked IS TRUE)
  EXECUTE FUNCTION public.trg_score_f1_season();
