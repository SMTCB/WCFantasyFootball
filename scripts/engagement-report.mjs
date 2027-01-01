// Engagement report: who opens the app, and who changes their team.
// Read-only. Run with `npm run report:engagement` (needs a linked Supabase CLI).
//
// Visits:  product_events 'app_open', at most one per person per device per UTC day.
// Changes: each round's saved squads compared with the round before, so a change undone
//          before the deadline is not seen. Players swapped by a draft do not count.
// Test leagues (name starting "test" or ending "_test") are left out, and so are
// accounts that only belong to test leagues.
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = `
with real_leagues as (
  select id, name, tournament_id, league_mode from leagues
  where name not ilike 'test%' and name not ilike '%\\_test'
),
test_only as (
  select user_id from league_members group by user_id
  having not bool_or(league_id in (select id from real_leagues))
),
opens as (
  select user_id, created_at from product_events
  where event = 'app_open' and user_id not in (select user_id from test_only)
),
snaps as (
  select l.tournament_id, split_part(s.matchday_id, '-r', 2)::int as round, s.matchday_id,
         s.league_id, s.user_id, l.name as league, l.league_mode,
         to_jsonb(s.players) as players, to_jsonb(s.starting_xi) as xi,
         s.captain_id, s.snapshotted_at
  from squad_matchday_snapshots s join real_leagues l on l.id = s.league_id
),
starts as (
  select tournament_id, round, min(snapshotted_at) as started_at from snaps group by 1, 2
),
teams as (
  select a.tournament_id, a.round, a.league, a.user_id,
    exists (select 1 from jsonb_array_elements_text(a.players) p
            where b.players ? p and (a.xi ? p) <> (b.xi ? p))
    or (a.captain_id is distinct from b.captain_id
        and (b.captain_id is null or a.players ? b.captain_id))
    or (a.league_mode <> 'draft' and not (a.players @> b.players and b.players @> a.players))
    or exists (select 1 from chips_used c where c.league_id = a.league_id
               and c.user_id = a.user_id and c.matchday_id = a.matchday_id)
    or exists (select 1 from daily_jokers j where j.league_id = a.league_id
               and j.user_id = a.user_id and j.matchday_id = a.matchday_id)
    or exists (select 1 from wishlist_draft_submissions w where w.league_id = a.league_id
               and w.user_id = a.user_id and w.round_number = a.round
               and w.carried_over_from is null) as changed,
    -- A round's visit window runs from the previous round's start to this one's.
    case when prev.started_at >= (select min(created_at) from opens) then
      exists (select 1 from opens o where o.user_id = a.user_id
              and o.created_at >= prev.started_at and o.created_at < cur.started_at)
    end as visited
  from snaps a
  join snaps b on b.league_id = a.league_id and b.user_id = a.user_id
              and b.tournament_id = a.tournament_id and b.round = a.round - 1
  join starts cur  on cur.tournament_id = a.tournament_id and cur.round = a.round
  join starts prev on prev.tournament_id = a.tournament_id and prev.round = a.round - 1
)`;

// Visit columns are null for rounds that began before visits were recorded in full.
const PEOPLE = `
  count(*) as teams,
  count(*) filter (where changed) as teams_changed,
  count(distinct user_id) as people,
  count(distinct user_id) filter (where changed) as changed,
  case when count(visited) > 0 then count(distinct user_id) filter (where visited) end as visited,
  case when count(visited) > 0 then
    round(100.0 * count(distinct user_id) filter (where visited and changed)
          / nullif(count(distinct user_id) filter (where visited), 0)) end as pct_visitors_changed`;

const SECTIONS = [
  ['People opening the app, by week (the current week is incomplete)', `${BASE}
    select to_char(date_trunc('week', created_at at time zone 'utc'), 'YYYY-MM-DD') as week_of,
           count(distinct user_id) as people,
           count(distinct (user_id, (created_at at time zone 'utc')::date)) as person_days
    from opens group by 1 order by 1`],
  ['By round', `${BASE}
    select coalesce(n.name, t.tournament_id) as competition, t.round, ${PEOPLE}
    from teams t left join tournaments n on n.forza_id::text = t.tournament_id::text
    group by t.tournament_id, n.name, t.round order by t.tournament_id, t.round`],
  ['By league and round', `${BASE}
    select league, round, ${PEOPLE}
    from teams group by tournament_id, league, round order by tournament_id, league, round`],
  // Shared to a chat or copied; which chat, and who saw it there, cannot be known.
  ['Shared with friends, and bets taken through a link, by week', `${BASE}
    select to_char(date_trunc('week', created_at at time zone 'utc'), 'YYYY-MM-DD') as week_of, event,
           count(*) as times, count(distinct user_id) as people
    from product_events
    where event in ('bet_link_shared', 'bet_link_taken', 'result_shared') and user_id not in (select user_id from test_only)
    group by 1, 2 order by 1, 2`],
];

const dir = mkdtempSync(join(tmpdir(), 'engagement-'));
try {
  for (const [i, [title, sql]] of SECTIONS.entries()) {
    const file = join(dir, `section${i}.sql`);
    writeFileSync(file, sql);
    const out = execSync(
      `npx supabase db query --linked --read-only -o json -f "${file}"`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 10 * 1024 * 1024 },
    );
    const parsed = JSON.parse(out.slice(out.search(/[[{]/)));
    console.log(`\n${title}`);
    console.table(parsed.rows ?? parsed);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
