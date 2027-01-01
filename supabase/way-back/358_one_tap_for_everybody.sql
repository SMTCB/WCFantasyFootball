-- The way back of 358_one_tap_for_everybody.sql: new Clubhouses are no longer added. Who is on the list stays on it: take out
-- by hand (DELETE FROM p2p_bet_circles WHERE …) the ones that have to go back to the forms of before.

ALTER TABLE circles DISABLE TRIGGER p2p_one_tap;
