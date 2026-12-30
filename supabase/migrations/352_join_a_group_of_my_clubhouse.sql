-- 352: a member of a Clubhouse can join its tennis and Formula 1 groups without typing the code.
--
-- Everybody in a Clubhouse sees its groups, but opening one you were not in led to another group.
-- The app now offers to join (GROUP-JOIN-1). Like the football leagues, a Clubhouse member may come in;
-- anybody else still needs the code. A group that is archived, or whose season is over, stays as it was.
--
-- Changes nothing that exists. Way back: DROP FUNCTION join_clubhouse_group(uuid, text, uuid).

CREATE OR REPLACE FUNCTION public.join_clubhouse_group(p_circle_id uuid, p_sport text, p_group_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_season   integer;
  v_archived boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM circle_members WHERE circle_id = p_circle_id AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  IF p_sport = 'tennis' THEN
    SELECT b.season_year, b.archived INTO v_season, v_archived
    FROM circle_player_boxes l JOIN player_boxes b ON b.id = l.player_box_id
    WHERE l.circle_id = p_circle_id AND b.id = p_group_id;
  ELSIF p_sport = 'f1' THEN
    SELECT p.season, p.archived INTO v_season, v_archived
    FROM circle_paddocks l JOIN paddocks p ON p.id = l.paddock_id
    WHERE l.circle_id = p_circle_id AND p.id = p_group_id;
  END IF;
  IF v_season IS NULL THEN RAISE EXCEPTION 'GROUP_NOT_FOUND'; END IF;
  IF v_archived OR v_season < current_season(p_sport) THEN RAISE EXCEPTION 'GROUP_OVER'; END IF;

  IF p_sport = 'tennis' THEN
    INSERT INTO player_box_members (player_box_id, user_id) VALUES (p_group_id, auth.uid()) ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO paddock_members (paddock_id, user_id, role) VALUES (p_group_id, auth.uid(), 'member') ON CONFLICT DO NOTHING;
  END IF;
  RETURN p_group_id;
END;
$$;
REVOKE ALL ON FUNCTION public.join_clubhouse_group(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_clubhouse_group(uuid, text, uuid) TO authenticated;
