-- 350: the men's tennis calendar of 2027, so Player's Boxes can play the new season.
--
-- A new season also needs its year in tennis_seasons. From this migration on, current_season('tennis')
-- is 2027, because every tournament of 2026 is over. Boxes of 2026 keep their own table (346).
--
-- Dates of the main draw as announced in December 2026. Squads lock when the first match can start: 11:00 on the
-- first day where it is played. The start of a draw is announced a few days before; the app admin can
-- change the lock time when opening the squads by hand.
-- The last column is the number of the tournament in the results feed.
-- Draws of 96 and 56 are not full: the best 32 or 8 skip the first round.

BEGIN;

INSERT INTO tennis_seasons (year, ace_cards_per_user) VALUES (2027, 4) ON CONFLICT (year) DO NOTHING;

INSERT INTO tennis_tournaments (season_year, name, tournament_type, surface, draw_size, start_date, end_date, roster_lock_at, sort_order, external_id)
SELECT 2027, c.name, c.kind::tennis_tournament_type, c.surface::tennis_surface, c.draw, c.first_day::date, c.last_day::date,
       (c.first_day || ' 11:00')::timestamp AT TIME ZONE c.zone, c.n, c.feed
FROM (VALUES
  ( 1, 'Australian Open', 'grand_slam',   'hard',        128, '2027-01-17', '2027-01-31', 'Australia/Melbourne', 22345),
  ( 2, 'Indian Wells',    'masters_1000', 'hard',         96, '2027-03-03', '2027-03-14', 'America/Los_Angeles', 22357),
  ( 3, 'Miami Open',      'masters_1000', 'hard',         96, '2027-03-17', '2027-03-28', 'America/New_York', 22358),
  ( 4, 'Monte-Carlo',     'masters_1000', 'clay',         56, '2027-04-04', '2027-04-11', 'Europe/Paris', 22362),
  ( 5, 'Madrid Open',     'masters_1000', 'clay',         96, '2027-04-21', '2027-05-02', 'Europe/Madrid', 22365),
  ( 6, 'Italian Open',    'masters_1000', 'clay',         96, '2027-05-05', '2027-05-16', 'Europe/Rome', 22366),
  ( 7, 'French Open',     'grand_slam',   'clay',        128, '2027-05-23', '2027-06-06', 'Europe/Paris', 22369),
  ( 8, 'Wimbledon',       'grand_slam',   'grass',       128, '2027-06-28', '2027-07-11', 'Europe/London', 22377),
  ( 9, 'Canadian Open',   'masters_1000', 'hard',         96, '2027-08-01', '2027-08-12', 'America/Toronto', 22386),
  (10, 'Cincinnati',      'masters_1000', 'hard',         96, '2027-08-12', '2027-08-22', 'America/New_York', 22387),
  (11, 'US Open',         'grand_slam',   'hard',        128, '2027-08-29', '2027-09-12', 'America/New_York', 22389),
  (12, 'Shanghai',        'masters_1000', 'hard',         96, '2027-10-06', '2027-10-17', 'Asia/Shanghai', 22396),
  (13, 'Paris Masters',   'masters_1000', 'hard',         56, '2027-11-01', '2027-11-07', 'Europe/Paris', 22402),
  (14, 'ATP Finals',      'atp_finals',   'hard_indoor',   8, '2027-11-14', '2027-11-21', 'Europe/Rome', 22404)
) AS c(n, name, kind, surface, draw, first_day, last_day, zone, feed)
WHERE NOT EXISTS (SELECT 1 FROM tennis_tournaments t WHERE t.season_year = 2027 AND t.name = c.name);

COMMIT;
