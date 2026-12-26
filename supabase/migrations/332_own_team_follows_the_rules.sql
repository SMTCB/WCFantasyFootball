-- 332: A person changes their own team only the way the app does.
--
-- Teams: the server alone makes and removes them, and alone writes transfer counts,
-- locks and chips. Once a round has started, the line-up follows the rule of
-- set_lineup(): nobody comes in whose match has started, and nobody who is still in
-- the team is taken out except through set_lineup().
-- Players kept for the knockout phase: readable by their owner, written only by
-- submit_knockout_keeps(). The draft reads them with the service role.
-- No data changes.

CREATE OR REPLACE FUNCTION public.guard_squad_protected_columns()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_tournament text := (regexp_match(OLD.matchday_id, '^(.+)-r(\d+)$'))[1];
  v_round      int  := (regexp_match(OLD.matchday_id, '^(.+)-r(\d+)$'))[2]::int;
BEGIN
  -- Only direct writes by a person. SECURITY DEFINER functions run as postgres and
  -- Edge Functions as service_role.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - ARRAY['players', 'starting_xi', 'captain_id'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['players', 'starting_xi', 'captain_id']) THEN
    RAISE EXCEPTION 'protected squad columns (budget/identity/transfers) can only change via server RPCs';
  END IF;

  -- The first captain is set by the app; after that only by set_captain().
  IF NEW.captain_id IS DISTINCT FROM OLD.captain_id AND OLD.captain_id IS NOT NULL THEN
    RAISE EXCEPTION 'captain can only be changed via set_captain (server-side)';
  END IF;

  IF NOT ( COALESCE(NEW.players, '{}') <@ COALESCE(OLD.players, '{}')
       AND COALESCE(OLD.players, '{}') <@ COALESCE(NEW.players, '{}') ) THEN
    RAISE EXCEPTION 'squad roster changes must go through transfers (server-side)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM fixtures
     WHERE tournament_id = v_tournament AND round_number = v_round AND status IN ('live', 'finished')
  ) THEN
    RETURN NEW;
  END IF;

  -- The round has started.
  IF NEW.players IS DISTINCT FROM OLD.players THEN
    RAISE EXCEPTION 'the order of the team is fixed once the round has started';
  END IF;

  -- The app proposes the first player. Anyone else could be picked for how he played.
  IF NEW.captain_id IS DISTINCT FROM OLD.captain_id AND NEW.captain_id IS DISTINCT FROM OLD.players[1] THEN
    RAISE EXCEPTION 'captain can only be changed via set_captain (server-side)';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(OLD.starting_xi) AS x
     WHERE x = ANY(OLD.players) AND x <> ALL(COALESCE(NEW.starting_xi, '{}'))
  ) OR COALESCE(array_length(NEW.starting_xi, 1), 0) > 11 THEN
    RAISE EXCEPTION 'substitutions go through set_lineup once the round has started';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM unnest(NEW.starting_xi) AS x
      JOIN players p  ON p.id = x
      JOIN fixtures f ON p.forza_team_id IN (f.home_team_forza_id, f.away_team_forza_id)
     WHERE x <> ALL(COALESCE(OLD.starting_xi, '{}'))
       AND f.tournament_id = v_tournament AND f.round_number = v_round AND f.status IN ('live', 'finished')
  ) THEN
    RAISE EXCEPTION 'a player whose match has started cannot come into the line-up';
  END IF;

  RETURN NEW;
END;
$function$;

-- What is left on squads for a person: read, and update their own.
DROP POLICY IF EXISTS "Users can manage own squad" ON public.squads;
DROP POLICY IF EXISTS "squads: owner insert" ON public.squads;
DROP POLICY IF EXISTS "squads: owner delete" ON public.squads;

DROP POLICY IF EXISTS keep_submissions_select ON public.knockout_keep_submissions;
DROP POLICY IF EXISTS keep_submissions_insert ON public.knockout_keep_submissions;
DROP POLICY IF EXISTS keep_submissions_update ON public.knockout_keep_submissions;
CREATE POLICY keep_submissions_own_read ON public.knockout_keep_submissions
  FOR SELECT TO authenticated USING (user_id = auth.uid());
