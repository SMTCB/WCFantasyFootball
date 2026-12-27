import { useEffect, useState } from 'react';

// Tennis constants and small helpers shared by the tennis screens and TennisKit.
// Leaf module: it imports nothing from the app, so it is safe at any depth
// (Rolldown TDZ rule, see CLAUDE.md).

export const SLOT_KEYS = ['tier1', 'tier2a', 'tier2b', 'tier3a', 'tier3b', 'tier4a', 'tier4b'];

export const TIERS = [
  { tier: 1, keys: ['tier1'],            name: 'Tier 1', seeds: 'Seeds 1–4' },
  { tier: 2, keys: ['tier2a', 'tier2b'], name: 'Tier 2', seeds: 'Seeds 5–16' },
  { tier: 3, keys: ['tier3a', 'tier3b'], name: 'Tier 3', seeds: 'Seeds 17–32' },
  { tier: 4, keys: ['tier4a', 'tier4b'], name: 'Tier 4', seeds: 'Dark Horses' },
];

export const SLOT_TIER = { tier1: 1, tier2a: 2, tier2b: 2, tier3a: 3, tier3b: 3, tier4a: 4, tier4b: 4 };

// Points per round won, by tier. Mirrors TIER_PTS in
// supabase/functions/score-tennis-tournament/scoring-logic.ts.
export const TIER_PTS = { 1: 2, 2: 3, 3: 4, 4: 6 };

// The numbers mirror scoring-logic.ts in score-tennis-tournament; change both together.
export const ACE_CARD_INFO = {
  underdog_boost:       { icon: 'rocket', label: 'Underdog Boost',       desc: '+15 pts if any of your Tier 3 or Tier 4 picks reaches the semi-final.' },
  safety_net:           { icon: 'shield', label: 'Safety Net',           desc: '+8 pts if your Tier 1 pick goes out in round 1 or 2.' },
  surface_specialist:   { icon: 'bolt',   label: 'Surface Specialist',   desc: '+12 pts if your captain reaches the semi-final.' },
  dark_horse_insurance: { icon: 'target', label: 'Dark Horse Insurance', desc: 'A Tier 4 pick who wins no match still scores 6 pts.' },
};
export const ACE_ORDER = ['underdog_boost', 'safety_net', 'surface_specialist', 'dark_horse_insurance'];

export const ROUND_LABEL = { r128: 'R128', r64: 'R64', r32: 'R32', r16: 'R16', qf: 'QF', sf: 'SF', runner_up: 'Runner-up', champion: 'Champion' };

export const SURFACE = {
  grass:       { label: 'Grass',  color: '#3E7D3A' },
  clay:        { label: 'Clay',   color: '#B4532A' },
  hard:        { label: 'Hard',   color: '#2F5D8A' },
  hard_indoor: { label: 'Indoor', color: '#5B4F8F' },
};
export const surfaceColor = s => SURFACE[s]?.color ?? '#5C6878';
export const surfaceLabel = s => SURFACE[s]?.label ?? (s ? s.replace('_', ' ') : '');

export const TYPE = {
  grand_slam:   { label: 'Grand Slam',   short: 'SLAM' },
  masters_1000: { label: 'Masters 1000', short: '1000' },
  atp_finals:   { label: 'ATP Finals',   short: 'FINALS' },
};
export const typeLabel = t => TYPE[t]?.label ?? 'Tournament';
export const typeShort = t => TYPE[t]?.short ?? '';

const SHORT = {
  'Australian Open': 'AO', 'Indian Wells': 'IW', 'Miami': 'MIA', 'Monte-Carlo': 'MC', 'Monte Carlo': 'MC',
  'Madrid': 'MAD', 'Rome': 'ROM', 'Roland-Garros': 'RG', 'Roland Garros': 'RG', 'French Open': 'RG',
  'Wimbledon': 'WIM', 'Canada': 'CAN', 'Toronto': 'CAN', 'Montreal': 'CAN', 'Cincinnati': 'CIN',
  'US Open': 'USO', 'Shanghai': 'SHA', 'Paris': 'PAR', 'ATP Finals': 'FIN',
};
// "WIM" for Wimbledon. Falls back to a word in the name, then the first letters.
export function tournamentCode(name) {
  if (!name) return '—';
  if (SHORT[name]) return SHORT[name];
  const hit = Object.keys(SHORT).find(k => name.toLowerCase().includes(k.toLowerCase()));
  if (hit) return SHORT[hit];
  return name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
}

// Three letters of the surname for a squad slot: "Carlos Alcaraz" -> "ALC".
export function playerCode(name) {
  if (!name) return '—';
  const last = name.trim().split(/\s+/).pop();
  return last.slice(0, 3).toUpperCase();
}

// Columns of the scoreboard for a draw: a 128 draw has 7 rounds, a 96 draw too
// (byes), a 64 draw 6. Early rounds show as R1, R2…, the last four by name.
const ROUND_TAIL = ['R16', 'QF', 'SF', 'F'];
export function drawRounds(drawSize) {
  const n = Math.max(4, Math.ceil(Math.log2(drawSize || 128)));
  const early = n - ROUND_TAIL.length;
  return [...Array.from({ length: early }, (_, i) => `R${i + 1}`), ...ROUND_TAIL];
}

// How many of the first rounds a player skipped. In a draw of 96 the best 32 do not play the first round, in one of 56 the best 8.
const ROUNDS = Object.keys(ROUND_LABEL);
export function roundsSkipped({ rounds_won, round_reached, seed, eliminated }, drawSize) {
  const full = 2 ** Math.ceil(Math.log2(drawSize || 128));
  if (full === drawSize) return 0;
  if (!eliminated || !round_reached) return seed && seed <= full - drawSize ? 1 : 0;
  const lostIn = ROUNDS.indexOf(round_reached) - (ROUNDS.length - 1 - Math.log2(full));
  return Math.max(0, lostIn - (rounds_won ?? 0));
}

// Live points for one player from the rounds they have won, doubled for the captain.
export function playerPoints(player, isCaptain) {
  const pts = (player?.rounds_won ?? 0) * (TIER_PTS[player?.tier] ?? 3);
  return isCaptain ? pts * 2 : pts;
}

// Best four Masters count. Returns the ids of the Masters scores that are dropped.
export function droppedMasters(scores) {
  const masters = scores.filter(s => s.type === 'masters_1000' && s.points != null);
  if (masters.length <= 4) return new Set();
  const sorted = [...masters].sort((a, b) => b.points - a.points);
  return new Set(sorted.slice(4).map(s => s.id));
}

export function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const pad = n => String(n).padStart(2, '0');

// { d: '1', h: '04', m: '22' } until a time, or null once it has passed.
export function countdownParts(ms) {
  if (ms == null || ms <= 0) return null;
  return {
    d: String(Math.floor(ms / 86400000)),
    h: pad(Math.floor((ms % 86400000) / 3600000)),
    m: pad(Math.floor((ms % 3600000) / 60000)),
  };
}
export function formatCountdown(ms) {
  const p = countdownParts(ms);
  if (!p) return null;
  return p.d !== '0' ? `${p.d}d ${p.h}h ${p.m}m` : `${p.h}h ${p.m}m`;
}

// "Mon 29 Jun 11:00" in the viewer's own time zone.
export function formatWhen(date) {
  if (!date) return '';
  const d = new Date(date);
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}
export function formatDay(date) {
  if (!date) return '';
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
export function formatRange(start, end) {
  if (!start) return '';
  return end ? `${formatDay(start)} – ${formatDay(end)}` : formatDay(start);
}

export function initials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  const s = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
  return s.toUpperCase();
}

// Squads (and ATP Finals group picks) can be changed until the countdown ends.
export const picksOpen = (t, now = Date.now()) =>
  t?.status === 'roster_open' && !(t.roster_lock_at && new Date(t.roster_lock_at).getTime() <= now);
