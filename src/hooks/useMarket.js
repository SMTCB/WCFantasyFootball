import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { normalizeIntelligence } from '../lib/intelligence';
import { normalisePlayer } from '../lib/players';
import { useAuth } from './useAuth';
import { useLeagueConfig } from './useLeagueConfig';

const must = ({ data, error }) => { if (error) throw error; return data; };

/**
 * Everything the market shows that does not change while it is open: the players, my team as
 * saved, this round and what a transfer costs. `status`: loading, ready or failed.
 */
export function useMarket(leagueId) {
  const { user } = useAuth();
  const userId = user?.id;
  const cfg = useLeagueConfig(leagueId);
  const { tournamentId } = cfg;
  const [data, setData] = useState({ status: 'loading' });

  useEffect(() => {
    if (cfg.loading || !userId) return undefined;
    let gone = false;
    load({ leagueId, tournamentId, userId, isClassic: cfg.format !== 'noduplicate' })
      .then(all => ({ status: 'ready', ...all }))
      .catch(err => { console.error('useMarket: could not load', err); return { status: 'failed' }; })
      .then(next => { if (!gone) setData(next); });
    return () => { gone = true; };
  }, [leagueId, tournamentId, userId, cfg.loading, cfg.format]);

  return { ...data, cfg };
}

async function load({ leagueId, tournamentId, userId, isClassic }) {
  if (!tournamentId) throw new Error('The league could not be read');
  const now = new Date().toISOString();
  const [players, statuses, squad, nextDeadline, played, settings, joker] = await Promise.all([
    supabase.from('players').select('*').eq('tournament_id', tournamentId).eq('is_active', true)
      .not('price', 'is', null).order('price', { ascending: false }).limit(5000).then(must),
    supabase.from('player_status').select('*'),
    supabase.from('squads').select('*').eq('user_id', userId).eq('league_id', leagueId)
      .order('created_at', { ascending: false }).limit(1).maybeSingle().then(must),
    supabase.from('matchday_deadlines').select('matchday_id').eq('tournament_id', tournamentId)
      .gt('deadline_at', now).order('deadline_at', { ascending: true }).limit(1).maybeSingle(),
    supabase.from('fixtures').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId).in('status', ['live', 'finished']),
    supabase.from('league_config').select('config_key, config_value').eq('league_id', leagueId)
      .in('config_key', ['transfers_per_round', 'transfer_penalty', 'free_transfers']),
    supabase.from('daily_jokers').select('player_id').eq('user_id', userId).eq('joker_date', now.slice(0, 10)).maybeSingle(),
  ]);
  const round = nextDeadline.data?.matchday_id ?? null;
  const setting = Object.fromEntries((settings.data ?? []).map(r => [r.config_key, r.config_value]));

  // Mine but not for sale (left the tournament, or without a price): still in my team.
  const listed = new Set(players.map(p => p.id));
  const missing = (squad?.players ?? []).filter(id => !listed.has(id));
  // The same round process-transfer looks at for "everyone may change freely".
  const suffix = squad?.matchday_id?.split('-')[1];
  const [notListed, fixtures, clubCap, rule] = await Promise.all([
    missing.length ? supabase.from('players').select('*').in('id', missing).then(must) : [],
    round ? supabase.from('fixtures').select('home_team, away_team, status, kickoff_at, home_score, away_score').eq('matchday_id', round) : {},
    round ? supabase.rpc('get_club_cap', { p_league_id: leagueId, p_matchday_id: round }) : {},
    isClassic && suffix ? supabase.from('club_cap_rules').select('unlimited_transfers').eq('tournament_id', tournamentId).eq('round_suffix', suffix).maybeSingle() : {},
  ]);

  const statusOf = new Map((statuses.data ?? []).map(s => [s.player_id, s]));
  return {
    players:  [...players, ...notListed].map(p => normalisePlayer({ ...p, intel: normalizeIntelligence(statusOf.get(p.id)) })),
    squad,
    round,
    fixtures: fixtures.data ?? [],
    clubCap:  clubCap.data ?? 3,
    jokerId:  joker.data?.player_id ?? null,
    perRound: Number(setting.transfers_per_round ?? 3),
    penalty:  setting.transfer_penalty ?? 4,
    // Why signings cost no points this round, when that is so for every manager.
    freeBecause: played.count === 0         ? 'before kickoff'
      : setting.free_transfers === true     ? 'enabled by commissioner'
      : rule.data?.unlimited_transfers      ? 'free for everyone this round'
      : null,
  };
}
