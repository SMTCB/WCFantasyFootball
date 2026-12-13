-- Migration 327: reactions and letters on the Paper's 'recap' and 'bets' sections
--
-- The Paper gained a round recap and a bets section. frontpage_reactions and
-- frontpage_comments restrict section_key to a fixed list, so reacting to (or writing
-- a letter about) either new section needs the two names added. Widening only: every
-- existing row already satisfies the new constraint.

ALTER TABLE public.frontpage_reactions
  DROP CONSTRAINT IF EXISTS frontpage_reactions_section_key_check,
  ADD CONSTRAINT frontpage_reactions_section_key_check
    CHECK (section_key IN ('lead', 'hot_take', 'transfers', 'scores', 'commissioner', 'recap', 'bets'));

ALTER TABLE public.frontpage_comments
  DROP CONSTRAINT IF EXISTS frontpage_comments_section_key_check,
  ADD CONSTRAINT frontpage_comments_section_key_check
    CHECK (section_key IN ('lead', 'hot_take', 'transfers', 'scores', 'commissioner', 'recap', 'bets'));
