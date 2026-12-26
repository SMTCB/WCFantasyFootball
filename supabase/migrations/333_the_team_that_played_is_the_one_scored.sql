-- 333: The team and captain that played a round are the ones its final count uses.
--
-- A round is settled 3h05 after its last kick-off (migration 326), but sync_squad_matchdays
-- moves teams on to the next round within half an hour of the last whistle. From then on
-- calculate-scores reads squad_matchday_snapshots, and that copy was taken at the first
-- kick-off: every substitution made during the round was lost at the final count.
--
-- Now the copy is renewed at the moment a team leaves the round, with the team it had until
-- then. A team that left before the round began has no copy, and gets none here.
-- No data changes.

CREATE OR REPLACE FUNCTION public.keep_team_of_finished_round()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
BEGIN
  UPDATE squad_matchday_snapshots
     SET starting_xi     = COALESCE(NULLIF(OLD.starting_xi, '{}'), OLD.players[1:11], '{}'),
         players         = COALESCE(OLD.players, '{}'),
         captain_id      = OLD.captain_id,
         snapshotted_at  = now(),
         snapshot_reason = 'round_left'
   WHERE squad_id = OLD.id AND matchday_id = OLD.matchday_id;
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.keep_team_of_finished_round() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_keep_team_of_finished_round ON public.squads;
CREATE TRIGGER trg_keep_team_of_finished_round
  AFTER UPDATE OF matchday_id ON public.squads
  FOR EACH ROW WHEN (OLD.matchday_id IS DISTINCT FROM NEW.matchday_id)
  EXECUTE FUNCTION public.keep_team_of_finished_round();
