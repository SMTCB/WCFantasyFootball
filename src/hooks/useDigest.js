import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { bulletText, capBreakingNews, entryMeta, parseBullets } from '../lib/gazette';
import { roundCard } from '../lib/roundCard';

const DAYS = 7;
const read = async query => {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
};

// The news of all my leagues and my own transfers, newest first.
async function readFeed(userId) {
  const since = new Date(Date.now() - DAYS * 864e5).toISOString();
  const [news, transfers] = await Promise.all([
    read(supabase.from('gazette_entries')
      .select('id, entry_type, league_id, headline, bullets, published_at, leagues(name)')
      .gte('published_at', since).order('published_at', { ascending: false })),
    read(supabase.from('transfers')
      .select('id, league_id, player_in, player_out, round_number, transferred_at, leagues(name)')
      .eq('user_id', userId).gte('transferred_at', since).order('transferred_at', { ascending: false })),
  ]);
  const ids = [...new Set(transfers.flatMap(t => [t.player_in, t.player_out]).filter(Boolean))];
  const players = ids.length ? await read(supabase.from('players').select('id, name, position').in('id', ids)) : [];
  const named = (mark, id) => {
    const p = players.find(x => x.id === id);
    return p && `${mark} ${p.name}  ${p.position}`;
  };
  return [
    ...capBreakingNews(news).map(e => ({
      id: `g-${e.id}`, ts: e.published_at, league: e.leagues?.name ?? 'League', ...entryMeta(e.entry_type),
      headline: e.headline, lines: parseBullets(e.bullets).map(bulletText).filter(Boolean),
    })),
    ...transfers.map(t => ({
      id: `t-${t.id}`, ts: t.transferred_at, league: t.leagues?.name ?? 'League', ...entryMeta('transfer'), color: 'var(--accent)',
      lines: [[named('▲', t.player_in), named('▼', t.player_out)].filter(Boolean).join('   ·   ') || `Transfer in round ${t.round_number}`],
    })),
  ].sort((a, b) => new Date(b.ts) - new Date(a.ts));
}

// My eleven in each league whose round is being played.
async function readRounds(userId) {
  const mine = (await read(supabase.from('league_members')
    .select('league_id, leagues(id, name, tournament_id, archived)').eq('user_id', userId)))
    .map(m => m.leagues).filter(l => l && !l.archived && l.tournament_id);
  if (!mine.length) return [];
  const deadlines = await read(supabase.from('matchday_deadlines').select('matchday_id, tournament_id')
    .in('tournament_id', [...new Set(mine.map(l => l.tournament_id))])
    .lte('deadline_at', new Date().toISOString()).order('deadline_at', { ascending: false }));

  const cards = await Promise.all(mine.map(async league => {
    const round = deadlines.find(d => d.tournament_id === league.tournament_id)?.matchday_id;
    if (!round) return null;
    const [[squad], fixtures] = await Promise.all([
      read(supabase.from('squads').select('id, players, starting_xi, captain_id')
        .eq('user_id', userId).eq('league_id', league.id).order('created_at', { ascending: false }).limit(1)),
      read(supabase.from('fixtures').select('id, home_team, away_team, status, kickoff_at, home_score, away_score')
        .eq('matchday_id', round).order('kickoff_at')),
    ]);
    const eleven = squad?.starting_xi?.length ? squad.starting_xi : (squad?.players ?? []).slice(0, 11);
    if (!eleven.length || fixtures.every(f => f.status === 'finished')) return null;
    const played = fixtures.filter(f => f.status === 'finished').map(f => f.id);
    const [players, stats, [points]] = await Promise.all([
      read(supabase.from('players').select('id, name, position, club, nationality').in('id', eleven)),
      played.length ? read(supabase.from('player_match_stats').select('player_id, fantasy_points, minutes_played')
        .in('player_id', eleven).in('fixture_id', played)) : [],
      read(supabase.from('fantasy_points').select('total').eq('squad_id', squad.id).eq('matchday_id', round).limit(1)),
    ]);
    return { id: league.id, league: league.name, ...roundCard({ round, eleven, captain: squad.captain_id, fixtures, players, stats }), total: Number(points?.total ?? 0) };
  }));
  return cards.filter(Boolean);
}

/** What the Weekly digest shows. `rounds` may come later, or not at all: the news does not wait for it. */
export function useDigest(userId) {
  const [feed, setFeed] = useState({ status: 'loading', items: [] });
  const [rounds, setRounds] = useState([]);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let gone = false;
    readFeed(userId).then(
      items => { if (!gone) setFeed({ status: 'ready', items }); },
      err => { console.error('[useDigest] news', err); if (!gone) setFeed({ status: 'failed', items: [] }); },
    );
    readRounds(userId).then(cards => { if (!gone) setRounds(cards); }, err => console.error('[useDigest] rounds', err));
    return () => { gone = true; };
  }, [userId, turn]);

  const retry = useCallback(() => { setFeed({ status: 'loading', items: [] }); setTurn(t => t + 1); }, []);
  return { ...feed, rounds, retry };
}
