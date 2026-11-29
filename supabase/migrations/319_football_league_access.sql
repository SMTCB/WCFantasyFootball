-- 319: football league access rules (SEC-LEAGUE-1)
--
-- Membership is created only by the SECURITY DEFINER RPCs (create_league,
-- join_league_by_code) and by the service role. A league row, including its
-- join code, is visible only to the people who need it: its members, its
-- creator, and members of a Clubhouse it belongs to. Clients may update only
-- the columns the commissioner tools write.
--
-- SELECT on both tables stays granted to anon on purpose: policies on other
-- tables subquery them, and revoking it would turn anon reads there from
-- "no rows" into "permission denied". With no policy for anon, anon sees none.
--
-- Rollback: backups/pre_319_league_access_rollback.sql

BEGIN;

-- ── league_members ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Users can join leagues"      ON public.league_members;
DROP POLICY IF EXISTS "league_members: self insert" ON public.league_members;
DROP POLICY IF EXISTS "league_members: public read" ON public.league_members;
-- Remaining: "Members can view membership" (signed-in read), "league_members: self delete".

REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON public.league_members FROM anon, authenticated;
REVOKE DELETE ON public.league_members FROM anon;

-- ── leagues ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "leagues: public read"             ON public.leagues;
DROP POLICY IF EXISTS "Members can view leagues"         ON public.leagues;
DROP POLICY IF EXISTS "Authenticated can create leagues" ON public.leagues;
DROP POLICY IF EXISTS "leagues: creator insert"          ON public.leagues;
DROP POLICY IF EXISTS "leagues: member and clubhouse read" ON public.leagues;

CREATE POLICY "leagues: member and clubhouse read" ON public.leagues
  FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_league_member(id)
    OR public.is_circle_member(circle_id)
    OR EXISTS (
      SELECT 1 FROM public.circle_leagues cl
      WHERE cl.league_id = leagues.id
        AND public.is_circle_member(cl.circle_id)
    )
  );

REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON public.leagues FROM anon, authenticated;
REVOKE DELETE ON public.leagues FROM anon;

-- Columns written by useCommissioner.js, AdminSeedScreen.jsx and the draft specs.
GRANT UPDATE (transfers_open, is_dry_run, draft_deadline, draft_list_size, archived, archived_at)
  ON public.leagues TO authenticated;

-- ── join_league_by_code ────────────────────────────────────────────────────
-- The two-argument form is kept for open browser tabs that still call it. It
-- now runs the same checks (including the entry fee) as the one-argument form.
-- p_user_id is ignored: the member is always auth.uid().
CREATE OR REPLACE FUNCTION public.join_league_by_code(p_code text, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.join_league_by_code(p_code);
END;
$$;

REVOKE ALL ON FUNCTION public.join_league_by_code(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_league_by_code(text, uuid) TO authenticated, service_role;

-- ── link_competition_to_clubhouse ──────────────────────────────────────────
-- Checks only that the caller owns the Clubhouse, not that they run the
-- competition being linked, which would hand them the league row under the
-- read policy above. No app code calls it (link_league_to_circle, which does
-- require the commissioner role, is the one in use).
REVOKE ALL ON FUNCTION public.link_competition_to_clubhouse(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_competition_to_clubhouse(uuid, text, uuid) TO service_role;

COMMIT;
