// What a league admin can choose from when making a bet: the matches of the round and the players.
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { matchesToOffer } from '../lib/leagueBets';

const read = async query => {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
};

/** The round people pick for: { status, matches, deadline, first, last }. Read once a kind of bet is chosen. */
function useRound(tournamentId, wanted, attempt) {
  const [round, setRound] = useState({ status: 'loading', matches: [] });
  useEffect(() => {
    if (!wanted || !tournamentId) return undefined;
    let stale = false;
    setRound({ status: 'loading', matches: [] });
    (async () => {
      const now = new Date().toISOString();
      const rounds = () => supabase.from('matchday_deadlines').select('matchday_id, deadline_at').eq('tournament_id', tournamentId).limit(1);
      const [[next], [current]] = await Promise.all([
        read(rounds().gt('deadline_at', now).order('deadline_at', { ascending: true })),
        read(rounds().lte('deadline_at', now).order('deadline_at', { ascending: false })),
      ]);
      const main = next ?? current;
      const all = main ? await read(supabase.from('fixtures')
        .select('id, home_team, away_team, kickoff_at, matchday_id')
        .eq('tournament_id', tournamentId)
        .in('matchday_id', [next, current].filter(Boolean).map(m => m.matchday_id))
        .order('kickoff_at', { ascending: true })) : [];
      const own = all.filter(m => m.matchday_id === main?.matchday_id);
      if (!stale) setRound({ status: 'ready', matches: matchesToOffer(all, { next, current }), deadline: main?.deadline_at, first: own[0]?.kickoff_at, last: own.at(-1)?.kickoff_at });
    })().catch(() => { if (!stale) setRound({ status: 'failed', matches: [] }); });
    return () => { stale = true; };
  }, [tournamentId, wanted, attempt]);
  return round;
}

/** Players for a bet: of the two clubs of the match, of the clubs that play between two dates, or of every club still in. */
async function readPlayers({ leagueId, tournamentId, wholeRound, anyPosition, clubs, from, to }) {
  let firstMatchAt = null;
  let only = clubs;
  if (wholeRound && from && to) {
    const matches = await read(supabase.from('fixtures')
      .select('home_team, away_team, kickoff_at')
      .eq('tournament_id', tournamentId)
      .gte('kickoff_at', new Date(from).toISOString())
      .lt('kickoff_at', new Date(new Date(to).getTime() + 60000).toISOString())
      .order('kickoff_at', { ascending: true })
      .limit(40));
    firstMatchAt = matches[0]?.kickoff_at ?? null;
    if (matches.length) only = [...new Set(matches.flatMap(m => [m.home_team, m.away_team]))];
  }
  if (!only) {
    const stillIn = await read(supabase.from('cup_active_clubs').select('club_id').eq('league_id', leagueId).is('eliminated_at', null));
    if (stillIn.length) only = stillIn.map(c => c.club_id);
  }
  let players = supabase.from('players').select('id, name, position, club')
    .in('position', anyPosition ? ['GK', 'FWD', 'MID', 'DEF'] : ['FWD', 'MID', 'DEF'])
    .eq('tournament_id', tournamentId)
    .order('price', { ascending: false })
    .limit(1000);
  if (only) players = players.in('club', only);
  return { list: await read(players), firstMatchAt };
}

function usePlayers(ask, attempt) {
  const [answer, setAnswer] = useState(null);
  const key = ask && JSON.stringify([ask, attempt]);
  useEffect(() => {
    if (!key) return undefined;
    let stale = false;
    readPlayers(JSON.parse(key)[0])
      .then(found => { if (!stale) setAnswer({ key, status: 'ready', ...found }); })
      .catch(() => { if (!stale) setAnswer({ key, status: 'failed', list: [] }); });
    return () => { stale = true; };
  }, [key]);
  // An answer to an earlier question (another match, other dates) is no answer to this one.
  return answer?.key === key ? answer : { status: 'loading', list: [] };
}

/** `from` and `to` are only given when the admin changed them; until then the dates of the round count. */
export function useBetChoices({ leagueId, tournamentId, type, match, from, to }) {
  const [attempt, setAttempt] = useState(0);
  const wholeRound = type?.scopeType === 'matchday';
  const round = useRound(tournamentId, !!type, attempt);
  const datesKnown = !wholeRound || round.status === 'ready';
  const players = usePlayers(type?.asks === 'players' && tournamentId && datesKnown ? {
    leagueId, tournamentId, wholeRound, anyPosition: !!type.allPositions,
    clubs: match ? [match.home_team, match.away_team] : null, ...(wholeRound ? { from: from ?? round.first, to: to ?? round.last } : {}),
  } : null, attempt);
  return { round, players: datesKnown ? players : { status: round.status, list: [] }, retry: () => setAttempt(n => n + 1) };
}
