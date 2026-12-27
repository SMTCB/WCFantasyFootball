import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logError } from '../_shared/log.ts';

const FN = 'process-transfer';
const POS_LIMITS = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
const SQUAD_MAX  = 15;
const CLUB_MAX_DEFAULT = 3;  // fallback club cap; overridden per-league by get_club_cap()
// This project's own Vercel previews, so a branch can be tested before it is released.
const PREVIEW_ORIGIN = /^https:\/\/wc-fantasy-football-[a-z0-9-]+-sdbs-projects-2d454051\.vercel\.app$/;

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin') ?? '';
  const allowedOrigin = (
    origin === 'https://wc-fantasy-football.vercel.app' ||
    PREVIEW_ORIGIN.test(origin) ||
    origin.startsWith('http://localhost')
  ) ? origin : 'https://wc-fantasy-football.vercel.app';
  const corsHeaders = {
    'Access-Control-Allow-Origin':  allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ ok: false, error: 'Unauthorised' }, 401, corsHeaders);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL'),
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    );

    // Resolve caller user_id from JWT
    const { data: { user }, error: authErr } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', ''),
    );
    if (authErr || !user) return json({ ok: false, error: 'Unauthorised' }, 401, corsHeaders);

    // { action: 'basket', sells: [ids], buys: [ids] } saves everything or nothing. The app sent one
    // call per player before ({ action: 'buy' | 'sell', player_id }); that is a basket of one.
    const { action, player_id, league_id, ...basket } = await req.json();
    if (!['buy', 'sell', 'basket'].includes(action)) return json({ ok: false, error: 'Unknown action' }, 400, corsHeaders);
    const ids   = list => [...new Set(Array.isArray(list) ? list.filter(id => id && typeof id === 'string') : [])];
    const sells = ids(action === 'basket' ? basket.sells : action === 'sell' ? [player_id] : []);
    const buys  = ids(action === 'basket' ? basket.buys  : action === 'buy'  ? [player_id] : []);
    const wanted = [...sells, ...buys];
    // Says no, and to which player, so the app can name them.
    const refuse = (id, status, error, more = {}) => json({ ok: false, error, player_id: id, ...more }, status, corsHeaders);

    if (!league_id || wanted.length === 0 || wanted.length > 2 * SQUAD_MAX) {
      return json({ ok: false, error: 'Missing required fields' }, 400, corsHeaders);
    }

    // The database is asked in three goes, everything that can be asked together at the same time.
    // One after the other it was 15 questions, and seconds when the server is busy. What the
    // answers mean, and who is refused first, is decided below, in a fixed order.
    // A question without an answer stops everything: "no team found" and "no answer" are not the same.
    const ask = async (...questions) => {
      const answers = await Promise.all(questions);
      const failed = answers.find(a => a.error);
      if (failed) throw Object.assign(new Error(failed.error.message), { noAnswer: true });
      return answers;
    };
    const now = new Date().toISOString();
    const [
      { data: membership }, { data: playerRows }, { data: freeWindow }, { data: winStatus },
      { data: squads }, { data: settings }, { data: eliminated },
    ] = await ask(
      // Is the caller a member of the league (SEC-3), and what kind of league is it?
      supabase.from('league_members').select('user_id, leagues(tournament_id, league_mode)')
        .eq('league_id', league_id).eq('user_id', user.id).maybeSingle(),
      // Prices come from here, never from the app (SEC-3).
      supabase.from('players').select('id, price, position, tournament_id, club, forza_team_id').in('id', wanted),
      supabase.from('transfer_windows').select('closes_at').eq('league_id', league_id).eq('window_type', 'unlimited')
        .lte('opens_at', now).gte('closes_at', now).limit(1).maybeSingle(),
      supabase.rpc('get_transfer_window_status', { p_league_id: league_id }),
      supabase.from('squads').select('id, players, budget_remaining, matchday_id, initial_build_complete')
        .eq('user_id', user.id).eq('league_id', league_id).order('created_at', { ascending: false }),
      supabase.from('league_config').select('config_key, config_value')
        .eq('league_id', league_id).in('config_key', ['free_transfers', 'current_repeats_allowed']),
      supabase.from('cup_active_clubs').select('club_id').eq('league_id', league_id).not('eliminated_at', 'is', null),
    );
    const setting = key => (settings ?? []).find(s => s.config_key === key);

    if (!membership) {
      return json({ ok: false, error: 'You are not a member of this league' }, 403, corsHeaders);
    }

    const tournamentId = membership?.leagues?.tournament_id ?? null;
    const leagueMode  = membership?.leagues?.league_mode ?? null;

    const player = Object.fromEntries((playerRows ?? []).map(p => [p.id, p]));

    for (const id of wanted) {
      const p = player[id];
      if (!p) return refuse(id, 400, 'Player not found');
      // Tournament isolation: every league is tied to exactly one competition.
      // A player from a different tournament can never enter this league's squads.
      if (tournamentId && p.tournament_id && p.tournament_id !== tournamentId) {
        return refuse(id, 400, 'This player is not part of this competition', { code: 'WRONG_TOURNAMENT' });
      }
      // An unpriced player (price NULL) must never be buyable: `?? 0` used to make
      // them free. New arrivals synced from Forza arrive unpriced until reviewed.
      if (p.price == null || !(Number(p.price) > 0)) {
        return refuse(id, 422, 'This player is not available yet', { code: 'PRICE_UNAVAILABLE' });
      }
    }

    // ── Free window check (commissioner override) ────────────────────────────
    // A commissioner can open an unlimited, time-bounded transfer window at any
    // point. When active it bypasses the deadline lock, live-fixture lock, and
    // the 3/round transfer limit. Normal constraints (budget, position, club cap,
    // draft ownership) still apply. The window is created via the admin panel.
    const inFreeWindow = !!freeWindow;

    // ── Resolve activeMatchdayId (needed for squad lookup, independent of window status) ──
    // Active round = lowest round with a scheduled/live fixture, else the highest
    // finished round — same logic as sync_squad_matchdays()/set_lineup(). The
    // previous "nearest upcoming deadline" lookup jumped to the NEXT round the
    // moment the current round's deadline passed, even while that round's fixtures
    // were still mostly 'scheduled' (caused #506 GW2 bug).
    //
    // Classic leagues allow unlimited shared ownership (null). In a draft league the cap is 0 other
    // owners, and grows as clubs are knocked out (L6.1). DR1: apply_relaxation_state() keeps it in
    // league_config: no row → strict (0 repeats); a number → that many; an explicit null → unlimited.
    const repeats = setting('current_repeats_allowed');
    let maxOtherOwners = null;
    if (buys.length > 0 && leagueMode !== 'classic') {
      maxOtherOwners = repeats ? (repeats.config_value === null ? null : Number(repeats.config_value)) : 0;
    }
    const nothing = { data: null };
    const ofTournament = (table, columns) => supabase.from(table).select(columns).eq('tournament_id', tournamentId);

    let liveQuery = supabase
      .from('fixtures')
      .select('home_team, away_team, home_team_forza_id, away_team_forza_id')
      .eq('status', 'live')
      .gte('kickoff_at', new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString())
      .not('matchday_id', 'is', null);
    if (tournamentId) liveQuery = liveQuery.eq('tournament_id', tournamentId);

    const [{ data: activeMatchday }, { data: configuredDeadlines }, { data: capRules }, { data: live }, { data: others }] = await ask(
      tournamentId ? supabase.rpc('get_active_matchday_id', { p_tournament_id: tournamentId }) : nothing,
      tournamentId ? ofTournament('matchday_deadlines', 'matchday_id') : nothing,
      tournamentId && leagueMode === 'classic' ? ofTournament('club_cap_rules', 'round_suffix, unlimited_transfers') : nothing,
      buys.some(id => player[id].forza_team_id) && !inFreeWindow ? liveQuery : nothing,
      maxOtherOwners !== null
        ? supabase.from('squads').select('user_id, players').eq('league_id', league_id).overlaps('players', buys).neq('user_id', user.id)
        : nothing,
    );
    const activeMatchdayId = activeMatchday ?? null;
    const configuredMatchdays = (configuredDeadlines ?? []).map(d => d.matchday_id);

    // ── Find or create the manager's squad for this league ───────────────────
    // DATA-5: the squad of the active round, when there is more than one.
    // DD-H4: else the newest one. In the 6 hours after a deadline the active round is already the
    // next one while the squad still belongs to the round before. A new, empty squad would lose the team.
    let squad = squads?.find(s => activeMatchdayId && s.matchday_id === activeMatchdayId) ?? squads?.[0];

    const [{ data: newSquad }, { count: startedCount }, { data: clubCapData }] = await ask(
      // First transfer in this league.
      squad ? nothing : supabase
        .from('squads')
        .insert({ user_id: user.id, league_id, players: [], budget_remaining: 100, matchday_id: activeMatchdayId })
        .select('id, players, budget_remaining, matchday_id, initial_build_complete')
        .single(),
      // Has any match of the rounds on the calendar begun?
      tournamentId && !inFreeWindow && configuredMatchdays.length > 0
        ? supabase.from('fixtures').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId)
          .in('matchday_id', configuredMatchdays).in('status', ['live', 'finished'])
        : nothing,
      // How many players of one club: depends on the round (club_cap_rules), else on the cup.
      buys.length > 0 ? supabase.rpc('get_club_cap', { p_league_id: league_id, p_matchday_id: activeMatchdayId }) : nothing,
    );
    squad ??= newSquad;
    const clubMax = clubCapData ?? CLUB_MAX_DEFAULT; // the screens show the same limit

    const currentPlayers = squad.players ?? [];

    // ── Transfer window enforcement ───────────────────────────────────────────
    // A squad that has never reached full size (initial_build_complete=false — e.g.
    // the draft lottery left it short due to pool exhaustion/unresolved picks, or
    // the lottery hasn't materialised a full squad yet) is exempt from the matchday
    // window lock so the manager can keep using the Market to finish building it,
    // even if the commissioner runs the draft after a matchday has started.
    // The latch is one-way (set by execute_transfer_atomic the moment the squad
    // first reaches full size), so a squad that completed once and later sold
    // below full size does NOT regain this exemption.
    const squadNeverCompleted = !squad.initial_build_complete;

    if (!inFreeWindow) {
      // Single source of truth for window status. get_transfer_window_status()
      // handles all cases: deadline lock, live-fixture lock, AND the post-match
      // scoring window (MAX kickoff + reopen_hours + 2h).
      // A pending/running wishlist draft locks the market for everyone, including
      // a squad that has never been full: they are allocated players by the draft
      // itself, and buying first would jump the queue ahead of the other managers'
      // wishlists. The never-completed exemption only covers the matchday/fixture
      // locks (finishing the squad build after the draft).
      const wishlistLocked = winStatus?.window_type === 'wishlist'
        || winStatus?.window_type === 'wishlist_running';
      const windowBlocks = !winStatus || winStatus.status !== 'open';

      if (wishlistLocked || (windowBlocks && !squadNeverCompleted)) {
        const opensAt = winStatus?.opens_at
          ? ` — opens ${new Date(winStatus.opens_at).toUTCString()}`
          : '';
        return json({
          ok:    false,
          code:  'WINDOW_CLOSED',
          error: `Transfer window closed${opensAt}`,
        }, 403, corsHeaders);
      }
    }

    // (#105) Reject if the specific player's team fixture is currently live.
    // Cost-lock at kickoff: price is frozen once a team's match starts.
    // Only applies to buys — selling is always allowed. Applies even to
    // squads exempt from the window lock above (price integrity, not a
    // "build your squad" restriction).
    // Guards: tournament_id isolation + matchday_id IS NOT NULL (no ghost fixtures).
    for (const id of buys) {
      const team = player[id].forza_team_id;
      const match = team && (live ?? []).find(f => String(f.home_team_forza_id) === String(team) || String(f.away_team_forza_id) === String(team));
      if (match) {
        return refuse(id, 403, `Transfer cost locked — ${match.home_team} vs ${match.away_team} has started (cost locked at kickoff)`, { code: 'TRANSFER_LOCKED' });
      }
    }

    // C6: enforce the per-round transfer limit against the ACTIVE round (the next
    // upcoming deadline), not the squad's stored matchday_id. A squad's matchday_id
    // only advances when a transfer is processed for a newer round — so a manager who
    // made 3 transfers in r1 and none in r2/r3 still has matchday_id='r1'. Using the
    // squad's own matchday_id would incorrectly check the r1 counter (3/3 = blocked)
    // rather than the r3 counter (0/3 = allowed).
    // Fallback to squad.matchday_id only when activeMatchdayId is null (genuinely
    // pre-competition, where no upcoming deadline exists yet).
    const enforceMatchdayId = activeMatchdayId
      ?? (/-r\d+$/.test(squad.matchday_id ?? '') ? squad.matchday_id : null);

    // Pre-competition bypass: before the first match of any configured matchday
    // has kicked off, transfers are unlimited. This lets managers freely adjust
    // their draft-allocated squads without burning per-round transfer budget.
    // Once any configured matchday fixture goes live or finishes, normal limits apply.
    // Scoped to configured matchdays (matchday_deadlines) so stale historical fixtures
    // in the same tournament don't falsely signal "competition started".
    // Free window: skip all limit enforcement.
    let limitMatchdayId = inFreeWindow ? null : enforceMatchdayId;
    if (configuredMatchdays.length > 0 && !startedCount) limitMatchdayId = null;

    // Initial build exemption: a squad that has never reached 15 players (e.g.
    // draft allocation gave fewer due to wish-list overlaps) is not subject to
    // the per-round transfer limit until it first becomes complete.
    // The latch (initial_build_complete) is a one-way flag set inside
    // execute_transfer_atomic the moment a buy pushes the squad to 15.
    // Selling back below 15 never resets it, closing the abuse vector.
    if (limitMatchdayId && !squad.initial_build_complete && currentPlayers.length < 15) {
      limitMatchdayId = null;
    }

    // Draft leagues: unlimited transfers (no free-transfer cap, no penalty buys).
    // league_mode is 'draft' for both standard draft and draft+H2H leagues
    // (format='noduplicate'); 'classic' leagues keep the per-round limit.
    // Passing p_matchday_id=null to execute_transfer_atomic skips the limit
    // check and the round_transfers/penalty_transfers counters entirely —
    // the same mechanism used by the bypasses above.
    if (leagueMode === 'draft') {
      limitMatchdayId = null;
    }

    // Group→knockout transition (classic leagues): automatic unlimited transfers,
    // no commissioner toggle needed. Driven by club_cap_rules.unlimited_transfers
    // for the squad's current round_suffix — a single row edit moves this to a
    // different round for any tournament. Independent of the manual free_transfers
    // toggle below (either condition lifts the cap).
    if (limitMatchdayId && leagueMode === 'classic' && tournamentId && squad.matchday_id) {
      const roundSuffix = squad.matchday_id.split('-')[1] ?? null;
      if (roundSuffix) {
        if ((capRules ?? []).some(r => r.round_suffix === roundSuffix && r.unlimited_transfers === true)) {
          limitMatchdayId = null;
        }
      }
    }

    // Free transfers (classic leagues): commissioner can toggle unlimited transfers
    // while the transfer window is open. Does not override the open/closed window
    // period — it only lifts the per-round cap for transfers that are already allowed.
    // Stored in league_config as { config_key: 'free_transfers', config_value: true }.
    if (limitMatchdayId && leagueMode === 'classic') {
      if (setting('free_transfers')?.config_value === true) {
        limitMatchdayId = null;
      }
    }

    const notMine = sells.find(id => !currentPlayers.includes(id));
    if (notMine) return refuse(notMine, 400, 'Player not in your squad');
    const alreadyMine = buys.find(id => currentPlayers.includes(id) && !sells.includes(id));
    if (alreadyMine) return refuse(alreadyMine, 400, 'You already own this player');

    if (buys.length > 0) {
      // Eliminated club check: in cup leagues, cannot buy players from knocked-out clubs.
      // Classic / non-cup leagues have no cup_active_clubs rows, so nothing matches.
      const out = new Set((eliminated ?? []).map(c => c.club_id));
      const gone = buys.find(id => out.has(player[id].club) || out.has(String(player[id].forza_team_id)));
      if (gone) {
        return refuse(gone, 400, `${player[gone].club ?? 'This club'} has been knocked out — you cannot buy their players`, { code: 'CLUB_ELIMINATED' });
      }

      if (maxOtherOwners !== null) {
        // Checked again when saving; this one can name the owner.
        const ownersOf = id => (others ?? []).filter(o => o.players.includes(id));
        const taken = buys.find(id => ownersOf(id).length > maxOtherOwners);
        if (taken) {
          const owners = ownersOf(taken);
          const { data: owner } = await supabase.from('users').select('username').eq('id', owners[0].user_id).maybeSingle();
          const takenBy = owner?.username ?? 'another manager';
          return refuse(taken, 409, maxOtherOwners > 0
            ? `Player already in ${owners.length} squad(s) — max ${maxOtherOwners} repeat(s) allowed currently`
            : `This player is already owned by ${takenBy} in this league`, { code: 'PLAYER_TAKEN', takenBy });
        }
      }
    }

    // Everything or nothing. Money, squad size, positions, clubs, owners and the transfers of this
    // round are checked inside, with the squad locked. It also ends this manager's auctions of who is sold.
    const { data: result, error: saveErr } = await supabase
      .rpc('execute_transfers_atomic', {
        p_squad_id:         squad.id,
        p_sells:            sells,
        p_buys:             buys,
        p_pos_limits:       POS_LIMITS,
        p_squad_max:        SQUAD_MAX,
        p_club_max:         clubMax,
        p_league_id:        league_id,
        p_matchday_id:      limitMatchdayId, // 106/C6: null pre-competition, real round once started
        p_max_other_owners: maxOtherOwners,
      });

    if (saveErr || !result?.ok) {
      const error  = result?.error ?? saveErr?.message ?? 'Transfer failed';
      const code   = result?.code  ?? 'TRANSFER_FAILED';
      const status = ['INSUFFICIENT_BUDGET', 'SQUAD_FULL', 'POSITION_LIMIT', 'CLUB_LIMIT'].includes(code) ? 400
        : ['ALREADY_OWNED', 'PLAYER_TAKEN'].includes(code) ? 409 : 500;
      if (status === 500) await logError(FN, 'error', 'Transfers not saved', { user_id: user.id, league_id, sells, buys, error });
      return refuse(result?.player_id ?? null, status, error, { code });
    }

    return json({
      ok:                  true,
      players:             result.players,
      budget_remaining:    result.budget_remaining,
      penalty_buy:         result.penalty_buy         ?? false,
      free_transfers_used: result.free_transfers_used ?? null,
      penalty_count:       result.penalty_count       ?? 0,
    }, 200, corsHeaders);

  } catch (err) {
    await logError(FN, 'critical', err.message, { stack: err.stack });
    if (err.noAnswer) return json({ ok: false, error: 'The server is busy. Please try again.', code: 'NO_ANSWER' }, 503, corsHeaders);
    return json({ ok: false, error: 'Internal server error' }, 500, corsHeaders);
  }
});

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}
