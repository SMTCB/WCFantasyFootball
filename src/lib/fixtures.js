// ── Team code lookup ──────────────────────────────────────────────────────────
// Falls back to the first 3 chars of the club name for any team not listed.
export const TEAM_CODES = {
  'Arsenal': 'ARS', 'Chelsea': 'CHE', 'Liverpool': 'LIV',
  'Man City': 'MCI', 'Manchester City': 'MCI',
  'Man Utd': 'MUN', 'Manchester United': 'MUN',
  'Spurs': 'TOT', 'Tottenham': 'TOT', 'Tottenham Hotspur': 'TOT',
  'Aston Villa': 'AVL', 'Newcastle': 'NEW', 'Newcastle United': 'NEW',
  'Brighton': 'BHA', 'Brighton & Hove Albion': 'BHA',
  'Fulham': 'FUL', 'Brentford': 'BRE', 'Crystal Palace': 'CRY',
  'Everton': 'EVE', 'Nottingham Forest': 'NFO',
  'West Ham': 'WHU', 'West Ham United': 'WHU',
  'Wolves': 'WOL', 'Wolverhampton': 'WOL',
  'Bournemouth': 'BOU', 'AFC Bournemouth': 'BOU',
  'Leeds United': 'LEE', 'Sheffield United': 'SHU',
  'Burnley': 'BUR', 'Luton': 'LUT', 'Sunderland': 'SUN',
  'Leicester City': 'LEI', 'Southampton': 'SOU',
  'Ipswich Town': 'IPS', 'Ipswich': 'IPS',
};

export function teamCode(name = '') {
  return TEAM_CODES[name] || (name || '???').substring(0, 3).toUpperCase();
}
