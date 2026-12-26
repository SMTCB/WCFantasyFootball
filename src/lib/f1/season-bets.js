// The ten Formula 1 season bets and what each is worth.
// The same numbers live in score_f1_season (migration 342); f1-season-points.test.js compares them.
export const SEASON_BETS = [
  { key: 'driver_champion',       label: 'Drivers’ champion',          type: 'driver', points: 200 },
  { key: 'driver_p2',             label: 'Drivers’ championship P2',   type: 'driver', points: 100 },
  { key: 'driver_p3',             label: 'Drivers’ championship P3',   type: 'driver', points: 100 },
  { key: 'constructor_champion',  label: 'Constructors’ champion',     type: 'team',   points: 200 },
  { key: 'last_constructor',      label: 'Last-placed team',           type: 'team',   points: 100 },
  { key: 'fewest_finishers_race', label: 'Race with fewest finishers', type: 'race',   points: 100 },
  { key: 'most_dnfs_driver',      label: 'Driver with most DNFs',      type: 'driver', points: 100 },
  { key: 'first_driver_replaced', label: 'First driver replaced',      type: 'driver', points: 100 },
  { key: 'most_poles',            label: 'Most pole positions',        type: 'driver', points: 100 },
  { key: 'most_podiums_no_win',   label: 'Most podiums without a win', type: 'driver', points: 100 },
];

// A result can be a tie, stored as "Lance Stroll,Valtteri Bottas".
export const tiedAnswers = result => (result ?? '').split(',').map(x => x.trim()).filter(Boolean);

// The points for one answer, or null while there is no result.
export function seasonBetPoints(bet, pick, results) {
  const answers = tiedAnswers(results?.[bet.key]);
  if (answers.length === 0) return null;
  return answers.includes(pick) ? bet.points : 0;
}
