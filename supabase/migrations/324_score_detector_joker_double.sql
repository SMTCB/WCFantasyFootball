-- Migration 324: get_score_discrepancies() counts the Joker the way live scoring does
--
-- Migration 292 added the detector when the Joker scored once. Since the
-- chips revision (#1130, 2026-10-31) calculate-scores' scoreSquadTotal() scores
-- a Joker who is outside the XI at double (ROUND(points) * 2), and a Joker who
-- is already in the XI adds nothing extra. The detector still counted the Joker
-- once, so every correct round with a Joker was reported as a discrepancy
-- (2026-12-06: 3 false positives in the real Champions League leagues,
-- plus the matching rows in the test league).
--
-- Only the joker_pts CTE changes: multiply by 2 and skip a Joker that is in
-- effective_xi. Signature, return columns and grants are unchanged, so
-- CREATE OR REPLACE keeps the existing service-role-only access. Read-only,
-- like the original. See 292 for the full background.

CREATE OR REPLACE FUNCTION get_score_discrepancies(p_matchday_id text DEFAULT NULL)
RETURNS TABLE (
  squad_id          uuid,
  league_id         uuid,
  matchday_id       text,
  stored_total      numeric,
  recomputed_total  numeric,
  diff              numeric
)
SECURITY DEFINER
SET search_path = public
LANGUAGE sql
STABLE
AS $$
  WITH frozen AS (
    SELECT
      fp.squad_id,
      s.league_id,
      fp.matchday_id,
      fp.total AS stored_total,
      fp.points_breakdown->>'effective_captain_id' AS captain_id,
      COALESCE((fp.points_breakdown->>'is_triple_captain')::boolean, false) AS is_tc,
      fp.points_breakdown->>'joker_player_id' AS joker_id,
      COALESCE((fp.points_breakdown->>'transfer_penalty_deduction')::numeric, 0) AS penalty_ded,
      fp.points_breakdown->'effective_xi' AS xi_json
    FROM fantasy_points fp
    JOIN squads s ON s.id = fp.squad_id
    WHERE fp.points_breakdown->'effective_xi' IS NOT NULL
      AND (p_matchday_id IS NULL OR fp.matchday_id = p_matchday_id)
  ),
  round_fixtures AS (
    SELECT DISTINCT matchday_id, id AS fixture_id
    FROM fixtures
    WHERE p_matchday_id IS NULL OR matchday_id = p_matchday_id
  ),
  xi_expanded AS (
    SELECT squad_id, matchday_id, jsonb_array_elements_text(xi_json) AS player_id
    FROM frozen
  ),
  xi_scored AS (
    SELECT
      x.squad_id,
      x.matchday_id,
      x.player_id,
      COALESCE(pms.fantasy_points, 0) AS raw_pts
    FROM xi_expanded x
    LEFT JOIN round_fixtures rf ON rf.matchday_id = x.matchday_id
    LEFT JOIN player_match_stats pms
      ON pms.player_id = x.player_id AND pms.fixture_id = rf.fixture_id
  ),
  xi_totals AS (
    SELECT
      xs.squad_id,
      xs.matchday_id,
      SUM(
        ROUND(xs.raw_pts) *
        CASE
          WHEN xs.player_id = f.captain_id THEN (CASE WHEN f.is_tc THEN 3 ELSE 2 END)
          ELSE 1
        END
      ) AS xi_total
    FROM xi_scored xs
    JOIN frozen f ON f.squad_id = xs.squad_id AND f.matchday_id = xs.matchday_id
    GROUP BY xs.squad_id, xs.matchday_id
  ),
  joker_pts AS (
    SELECT
      f.squad_id,
      f.matchday_id,
      COALESCE(ROUND(SUM(pms.fantasy_points)), 0) * 2 AS joker_total
    FROM frozen f
    LEFT JOIN round_fixtures rf ON rf.matchday_id = f.matchday_id
    LEFT JOIN player_match_stats pms
      ON pms.player_id = f.joker_id AND pms.fixture_id = rf.fixture_id
    WHERE f.joker_id IS NOT NULL
      AND NOT (f.xi_json ? f.joker_id)
    GROUP BY f.squad_id, f.matchday_id
  )
  SELECT
    f.squad_id,
    f.league_id,
    f.matchday_id,
    f.stored_total,
    (xt.xi_total + COALESCE(jp.joker_total, 0) - f.penalty_ded) AS recomputed_total,
    (f.stored_total - (xt.xi_total + COALESCE(jp.joker_total, 0) - f.penalty_ded)) AS diff
  FROM frozen f
  JOIN xi_totals xt ON xt.squad_id = f.squad_id AND xt.matchday_id = f.matchday_id
  LEFT JOIN joker_pts jp ON jp.squad_id = f.squad_id AND jp.matchday_id = f.matchday_id
  WHERE f.stored_total <> (xt.xi_total + COALESCE(jp.joker_total, 0) - f.penalty_ded)
  ORDER BY f.matchday_id, ABS(f.stored_total - (xt.xi_total + COALESCE(jp.joker_total, 0) - f.penalty_ded)) DESC;
$$;

-- Service role only — consumed by the reconcile-scores Edge Function, not the client.
