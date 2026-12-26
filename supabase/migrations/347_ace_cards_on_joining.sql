-- Everyone in a tennis group gets the four Ace Cards of its season on joining. Until now they only
-- came from issue_season_ace_cards(), which nothing calls, so almost nobody ever had one.
CREATE OR REPLACE FUNCTION public.give_ace_cards()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO tennis_ace_cards (user_id, season_year, card_type)
  SELECT NEW.user_id, b.season_year, c.card_type
  FROM player_boxes b
  JOIN tennis_seasons s ON s.year = b.season_year -- a season not set up yet has no cards, and joining still works
  CROSS JOIN (VALUES ('underdog_boost'), ('safety_net'), ('surface_specialist'), ('dark_horse_insurance')) AS c(card_type)
  WHERE b.id = NEW.player_box_id
  ON CONFLICT (user_id, season_year, card_type) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.give_ace_cards() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS give_ace_cards ON player_box_members;
CREATE TRIGGER give_ace_cards AFTER INSERT ON player_box_members
  FOR EACH ROW EXECUTE FUNCTION public.give_ace_cards();

-- The people who are already in a group.
SELECT issue_season_ace_cards(year) FROM tennis_seasons;
