-- Every Clubhouse makes bets in one tap (phase 1, step 4), also the ones made from now on.
--
-- Until now p2p_bet_circles was filled by hand. This puts in every Clubhouse that is there, and a trigger adds each new one.
-- Taking a Clubhouse out of the list still gives it the forms of before.
-- Adds rows to that one table. Changes nothing in the Clubhouses themselves, in the leagues or in any bet.

INSERT INTO p2p_bet_circles (circle_id) SELECT id FROM circles ON CONFLICT DO NOTHING;

CREATE FUNCTION trg_p2p_one_tap() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  INSERT INTO p2p_bet_circles (circle_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$function$;
REVOKE EXECUTE ON FUNCTION trg_p2p_one_tap() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER p2p_one_tap AFTER INSERT ON circles FOR EACH ROW EXECUTE FUNCTION trg_p2p_one_tap();

COMMENT ON TABLE p2p_bet_circles IS 'The Clubhouses that make bets in one tap: all of them, since 358.';
