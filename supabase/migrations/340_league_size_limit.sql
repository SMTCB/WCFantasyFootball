-- A football league takes up to 20 people, and the league's own setting decides.
-- Until now joining stopped at 20 whatever the league's setting (10) said.
-- No screen ever let anyone choose a limit, so every 10 is the old default.

ALTER TABLE public.leagues ALTER COLUMN max_members SET DEFAULT 20;
UPDATE public.leagues SET max_members = 20 WHERE max_members IS NULL OR max_members = 10;

CREATE OR REPLACE FUNCTION public.join_league_by_code(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller       uuid := auth.uid();
  v_league_id    uuid;
  v_member_count int;
  v_max_members  int;
  v_entry_fee    int  := 0;
  v_fee_cfg      text;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('error', 'UNAUTHORIZED');
  END IF;

  -- The lock makes two people who join at the same moment wait for each other,
  -- so the last place cannot be given away twice.
  SELECT id, COALESCE(max_members, 20) INTO v_league_id, v_max_members
  FROM public.leagues
  WHERE join_code = UPPER(p_code)
  FOR UPDATE;

  IF v_league_id IS NULL THEN
    RETURN jsonb_build_object('error', 'LEAGUE_NOT_FOUND');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.league_members
    WHERE league_id = v_league_id AND user_id = v_caller
  ) THEN
    RETURN jsonb_build_object('error', 'ALREADY_MEMBER');
  END IF;

  SELECT COUNT(*) INTO v_member_count
  FROM public.league_members
  WHERE league_id = v_league_id;

  IF v_member_count >= v_max_members THEN
    RETURN jsonb_build_object('error', 'LEAGUE_FULL');
  END IF;

  -- Check for coin entry fee in league_config
  SELECT config_value INTO v_fee_cfg
  FROM public.league_config
  WHERE league_id = v_league_id AND config_key = 'coin_entry_fee';

  IF v_fee_cfg IS NOT NULL THEN
    v_entry_fee := COALESCE(v_fee_cfg::int, 0);
  END IF;

  -- Debit entry fee before inserting member (atomic: fee fails → no join)
  IF v_entry_fee > 0 THEN
    BEGIN
      PERFORM _debit_entry_fee(v_caller, v_entry_fee, v_league_id);
    EXCEPTION
      WHEN OTHERS THEN
        RETURN jsonb_build_object(
          'error',      SQLERRM,
          'entry_fee',  v_entry_fee
        );
    END;
  END IF;

  INSERT INTO public.league_members (league_id, user_id, role)
  VALUES (v_league_id, v_caller, 'member');

  RETURN jsonb_build_object(
    'league_id',  v_league_id,
    'name',       (SELECT name FROM public.leagues WHERE id = v_league_id),
    'entry_fee',  v_entry_fee,
    'success',    true
  );
END;
$function$;
