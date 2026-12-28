-- 351: the Formula 1 season of 2027, so new groups can play it.
--
-- From this migration on, current_season('f1') is 2027, because 2026 is over. Groups of 2026 keep their
-- own table (346). Nothing of 2026 is changed.
--
-- Calendar as announced in September 2026: 24 races, 10 with a sprint. Picks close five minutes before
-- race_at, so check the start times again in the week before the first race and after any change.
-- Las Vegas is raced on Saturday evening there, which is Sunday in UTC.
-- The special question of each race is that of 2026, moved where the race changed its place or its sprint.

BEGIN;

INSERT INTO f1_seasons (season, starts_at, ends_at)
VALUES (2027, '2027-03-01T00:00:00Z', '2027-12-21T00:00:00Z') ON CONFLICT (season) DO NOTHING;

-- The answers to the season bets, empty and open until the app admin locks them.
INSERT INTO f1_year_results (season, is_final, is_bets_locked) VALUES (2027, false, false) ON CONFLICT (season) DO NOTHING;

INSERT INTO f1_races (season, round_number, gp_name, circuit, race_date, is_saturday, race_at, status,
                      special_category_question, special_category_type, special_category_options)
SELECT 2027, c.round, c.gp, c.circuit, c.day::date, c.saturday, c.starts::timestamptz, 'scheduled',
       c.question, c.kind, string_to_array(c.options, ',')
FROM (VALUES
  ( 1, 'Bahrain GP', 'Bahrain International', '2027-03-14', false, '2027-03-14T15:00:00Z', 'Sprint race winner', 'driver', NULL),
  ( 2, 'Saudi Arabian GP', 'Jeddah Corniche Circuit', '2027-03-21', false, '2027-03-21T18:00:00Z', 'Number of safety car entries', 'options', '0,1,2,3+'),
  ( 3, 'Australian GP', 'Albert Park', '2027-04-04', false, '2027-04-04T05:00:00Z', 'Number of pit stops by the 1st place finisher', 'options', '1,2,3,4+'),
  ( 4, 'Japanese GP', 'Suzuka', '2027-04-11', false, '2027-04-11T06:00:00Z', 'Fastest lap', 'driver', NULL),
  ( 5, 'Chinese GP', 'Shanghai International', '2027-04-18', false, '2027-04-18T07:00:00Z', 'Driver who will receive a penalty during the race', 'driver', NULL),
  ( 6, 'Miami GP', 'Miami International', '2027-05-02', false, '2027-05-02T20:00:00Z', 'Driver of the Day', 'driver', NULL),
  ( 7, 'Canadian GP', 'Circuit Gilles Villeneuve', '2027-05-23', false, '2027-05-23T19:00:00Z', 'Driver of the Day', 'driver', NULL),
  ( 8, 'Monaco GP', 'Circuit de Monaco', '2027-06-06', false, '2027-06-06T13:00:00Z', 'Team with the slowest pit stop', 'team', NULL),
  ( 9, 'Portuguese GP', 'Algarve International', '2027-06-20', false, '2027-06-20T14:00:00Z', 'Driver who recovers the most positions', 'driver', NULL),
  (10, 'British GP', 'Silverstone', '2027-07-04', false, '2027-07-04T14:00:00Z', 'Number of DNFs', 'options', '0,1,2,3+'),
  (11, 'Austrian GP', 'Red Bull Ring', '2027-07-11', false, '2027-07-11T13:00:00Z', 'Time gap between 1st and 2nd place finisher', 'options', 'Under 1 second,1–5 seconds,5–10 seconds,10+ seconds'),
  (12, 'Belgian GP', 'Spa-Francorchamps', '2027-07-25', false, '2027-07-25T13:00:00Z', 'Team with the fastest pit stop', 'team', NULL),
  (13, 'Hungarian GP', 'Hungaroring', '2027-08-01', false, '2027-08-01T13:00:00Z', 'Number of DNFs', 'options', '0,1,2,3+'),
  (14, 'Italian GP', 'Monza', '2027-09-05', false, '2027-09-05T13:00:00Z', 'Number of safety car entries', 'options', '0,1,2,3+'),
  (15, 'Spanish GP (Madrid)', 'Madrid Street Circuit', '2027-09-12', false, '2027-09-12T13:00:00Z', 'Team with fewest combined points', 'team', NULL),
  (16, 'Azerbaijan GP', 'Baku City Circuit', '2027-09-26', false, '2027-09-26T11:00:00Z', 'Number of safety car entries', 'options', '0,1,2,3+'),
  (17, 'Turkish GP', 'Istanbul Park', '2027-10-03', false, '2027-10-03T12:00:00Z', 'Team with the fastest pit stop', 'team', NULL),
  (18, 'Singapore GP', 'Marina Bay Street Circuit', '2027-10-10', false, '2027-10-10T12:00:00Z', 'Team with greatest gap between driver championship positions', 'team', NULL),
  (19, 'United States GP', 'Circuit of the Americas', '2027-10-24', false, '2027-10-24T20:00:00Z', 'Driver leading at the end of lap 1', 'driver', NULL),
  (20, 'Mexico City GP', 'Autodromo Hermanos Rodriguez', '2027-10-31', false, '2027-10-31T20:00:00Z', 'Number of safety car entries', 'options', '0,1,2,3+'),
  (21, 'Sao Paulo GP', 'Autodromo Jose Carlos Pace', '2027-11-07', false, '2027-11-07T17:00:00Z', 'First retirement', 'driver', NULL),
  (22, 'Las Vegas GP', 'Las Vegas Strip Circuit', '2027-11-20', true, '2027-11-21T04:00:00Z', 'Driver of the Day', 'driver', NULL),
  (23, 'Qatar GP', 'Lusail International', '2027-12-05', false, '2027-12-05T16:00:00Z', 'Driver who loses the most positions from grid to finish', 'driver', NULL),
  (24, 'Abu Dhabi GP', 'Yas Marina Circuit', '2027-12-12', false, '2027-12-12T13:00:00Z', 'Team with the fastest pit stop', 'team', NULL)
) AS c(round, gp, circuit, day, saturday, starts, question, kind, options)
ON CONFLICT (season, round_number) DO NOTHING;

COMMIT;
