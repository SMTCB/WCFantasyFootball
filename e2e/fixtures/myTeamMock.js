// Fixed test league and squad for the My team tab tests (S30 / MD-11, S31 / MD-12).
// The demo user has no league in the live database, so without this the tab
// tests would always skip. Every Supabase REST call is answered from here;
// writes and unknown RPCs return empty, and `calls` records each RPC (and each
// process-transfer request, as name 'process-transfer') so a test can check
// what the tab sent. Options: `xi` (starting XI ids), `backwards` (the database
// lists the players the other way round), `window` ('open' | 'upcoming'), `joker` (chip
// status), `failTransfer(body)` (true makes that transfer fail), `owned` (player ids, when
// the team is not complete; null: no team yet) and the `budget` that goes with it, `locks` (players taken off this round), `lineup` (what the
// server answers to a substitution), `next` (the two clubs of a match next round), `sentOff` (red cards: player, club, kick-off), `auctions` (listings) `changed(table)` (the rows a change found, [] for none) and `refuse(method, table, url)`
// (true makes that call fail, a text is what the server says). Writes are recorded too, as 'PATCH squads', and transfers
// and changes to the squad stay, as they would in the database.

// `squad`: changes to my squad row. For the league screen: `league` (changes to the league row), `mine` (false: I have not joined),
// `rivals` (their squads), `rows` (extra tables, or other rows for one) and `answers` (what an RPC
// returns, or a function of its arguments).

export const MOCK_LEAGUE_ID = 'TEST_L1';
const DEMO = '00000000-0000-0000-0000-000000000000';
const future = d => new Date(Date.now() + d * 864e5).toISOString();

const PLAYERS = [
  ['p1', 'Raya', 'GK', 'Arsenal', 5.5], ['p2', 'Pickford', 'GK', 'Everton', 5.0],
  ['p3', 'Saliba', 'DEF', 'Arsenal', 6.0], ['p4', 'Gabriel', 'DEF', 'Arsenal', 6.0], ['p5', 'Gvardiol', 'DEF', 'Manchester City', 6.0],
  ['p6', 'Van Dijk', 'DEF', 'Liverpool', 6.5], ['p7', 'Mykolenko', 'DEF', 'Everton', 4.5],
  ['p8', 'Saka', 'MID', 'Arsenal', 10.0], ['p9', 'Rice', 'MID', 'Arsenal', 6.5], ['p10', 'Palmer', 'MID', 'Chelsea', 10.5],
  ['p11', 'Mbeumo', 'MID', 'Manchester United', 8.0], ['p12', 'Andreas', 'MID', 'Fulham', 5.5],
  ['p13', 'Isak', 'FWD', 'Liverpool', 10.5], ['p14', 'Haaland', 'FWD', 'Manchester City', 14.5], ['p15', 'Wissa', 'FWD', 'Newcastle United', 6.0],
].map(([id, name, position, club, price]) => ({ id, name, position, club, price, tournament_id: 'T1', forza_id: id }));
// Free agents for the Replace picker and the market sheet (S31).
const MARKET = [
  ['m1', 'Watkins', 'FWD', 'Aston Villa', 9.0], ['m2', 'Solanke', 'FWD', 'Tottenham Hotspur', 7.5],
  ['m3', 'Expensive', 'FWD', 'Real Test FC', 12.0], ['m4', 'Odegaard', 'MID', 'Arsenal', 8.5],
  ['m5', 'Wharton', 'MID', 'Crystal Palace', 5.0], ['m6', 'Munoz', 'DEF', 'Crystal Palace', 4.5],
].map(([id, name, position, club, price]) => ({ id, name, position, club, price, tournament_id: 'T1', forza_id: id }));
const XI = ['p1', 'p3', 'p4', 'p5', 'p8', 'p9', 'p10', 'p11', 'p13', 'p14', 'p15'];

const league = {
  id: MOCK_LEAGUE_ID, name: 'TEST_Sunday League', tournament_id: 'T1', format: 'classic', h2h_enabled: false,
  league_mode: 'classic', archived: false, budget_total: 100, squad_size: 15, chips_enabled: true,
  commissioner_id: DEMO, invite_code: 'TEST01', circle_id: 'TEST_C1', sport: 'football', created_at: '2026-08-01T00:00:00Z',
};

// `draft` (S32): a draft (no-duplicate) league whose lottery has run, with the
// market locked for the wishlist window, so free buys are not allowed.
function tables({ draft = false, xi = XI, backwards = false, owned = PLAYERS.map(p => p.id), locks = [], auctions = [], budget = 3.5, sentOff = [], next = null, league: changes = {}, mine = true, rivals = [], rows = {}, squad = {} } = {}) {
  const lg = { ...league, ...(draft ? { format: 'noduplicate', league_mode: 'draft' } : {}), ...changes };
  return {
    draft_allocations: draft ? [{ id: 'TEST_DA1', league_id: MOCK_LEAGUE_ID, user_id: DEMO, allocated_players: PLAYERS.map(p => p.id) }] : [],
    league_members: [
      ...(!mine ? [] : [{ league_id: MOCK_LEAGUE_ID, user_id: DEMO, rank: 2, total_points: 412, leagues: lg, users: { username: 'Demo Manager' } }]),
      { league_id: MOCK_LEAGUE_ID, user_id: 'u2', rank: 1, total_points: 430, leagues: lg, users: { username: 'Priya' } },
      { league_id: MOCK_LEAGUE_ID, user_id: 'u3', rank: 3, total_points: 388, leagues: lg, users: { username: 'Tom' } },
    ],
    leagues: [lg],
    squads: [{
      id: 'TEST_S1', user_id: DEMO, league_id: MOCK_LEAGUE_ID, matchday_id: 'M1', players: owned,
      starting_xi: xi, captain_id: 'p10', budget_remaining: budget, is_triple_captain: false, lineup_locks: { M1: locks },
      created_at: '2026-11-20T00:00:00Z', ...squad,
    }, ...rivals.map(([user_id, players]) => ({ id: `S-${user_id}`, user_id, league_id: MOCK_LEAGUE_ID, matchday_id: 'M1', players, starting_xi: [], created_at: '2026-11-19T00:00:00Z' }))],
    players: backwards ? [...PLAYERS, ...MARKET].reverse() : [...PLAYERS, ...MARKET],
    player_status: [
      { player_id: 'p8', status: 'injured', reason: 'Hamstring', confidence: 90 },
      { player_id: 'p13', status: 'doubtful', reason: 'Knock', confidence: 50 },
    ],
    player_match_stats: [
      ...sentOff.map(([player_id, club, kickoff_at]) => ({ player_id, red_cards: 1, fantasy_points: 0, fixture_id: 'F0', players: { club }, fixtures: { kickoff_at } })),
      { player_id: 'p10', fantasy_points: 8, fixture_id: 'F1' },
      { player_id: 'p14', fantasy_points: 9, fixture_id: 'F2' },
    ],
    fixtures: [
      { id: 'F1', round_number: 1, matchday_id: 'M1', status: 'finished', home_team: 'Chelsea', away_team: 'Arsenal', home_score: 1, away_score: 1, kickoff_at: '2026-11-20T15:00:00Z', tournament_id: 'T1' },
      { id: 'F2', round_number: 1, matchday_id: 'M1', status: 'finished', home_team: 'Manchester City', away_team: 'Liverpool', home_score: 2, away_score: 0, kickoff_at: '2026-11-20T17:30:00Z', tournament_id: 'T1' },
      // Manchester City lost to the first of the two in the round before.
      ...(next ? [{ id: 'F2b', round_number: 2, matchday_id: 'M1b', status: 'finished', home_team: next[0], away_team: 'Manchester City', home_score: 1, away_score: 0, kickoff_at: '2026-11-24T20:00:00Z', tournament_id: 'T1' },
        { id: 'F3', round_number: 3, matchday_id: 'M2', status: 'scheduled', home_team: next[0], away_team: next[1], home_score: null, away_score: null, kickoff_at: future(9), tournament_id: 'T1' }] : []),
    ],
    auction_listings: auctions.map(a => ({ status: 'open', league_id: MOCK_LEAGUE_ID, seller_id: 'TEST_S1', starting_bid: 5, current_bid: 5, highest_bidder_id: null, deadline_at: future(1), ...a })),
    matchday_deadlines: [{ deadline_at: future(2), matchday_id: 'M1', tournament_id: 'T1' }],
    ...rows,
  };
}

function rpcs({ window = 'open', joker = 'used', draft = false, lineup = { ok: true }, answers = {} } = {}) {
  const windowType = draft ? 'wishlist' : 'unlimited';
  return {
    get_my_chips: { round: 'M1', disabled: false, chips: { triple_captain: { status: 'available' }, joker: { status: joker }, max_cap: { status: 'available' } } },
    get_transfer_window_status: window === 'open'
      ? { status: 'open', closes_at: future(2), opens_at: null, transfers_remaining: null, window_type: windowType }
      : { status: window, closes_at: null, opens_at: future(1), transfers_remaining: null, window_type: windowType },
    get_club_cap: 3,
    set_captain: { ok: true },
    set_lineup: lineup,
    ...answers,
  };
}

// PostgREST `in.(a,b)` list, with or without quotes.
const inList = v => v.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, ''));

export async function mockMyTeam(page, opts = {}) {
  const calls = [];
  const TABLE = tables(opts);
  const RPC = rpcs(opts);
  const row = TABLE.squads[0];
  if (opts.owned === null) { Object.assign(row, { players: [], starting_xi: [], captain_id: null }); TABLE.squads = []; }
  await page.route('**/functions/v1/process-transfer?*', async route => {
    const body = route.request().postDataJSON();
    calls.push({ name: 'process-transfer', args: body });
    if (opts.failTransfer?.(body)) {
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Squad full', player_id: body.buys[0] }) });
    }
    const mine = TABLE.squads[0] ??= row; // the first signing makes the team
    mine.players = [...mine.players.filter(id => !(body.sells ?? []).includes(id)), ...(body.buys ?? [])];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, players: mine.players, budget_remaining: 3.5 }) });
  });
  await page.route(/\/rest\/v1\//, async route => {
    const req = route.request();
    const url = new URL(req.url());
    const m = url.pathname.match(/\/rest\/v1\/(rpc\/)?([^/?]+)/);
    const isRpc = !!m?.[1];
    const name = m?.[2];
    if (isRpc) calls.push({ name, args: req.postDataJSON?.() ?? null });
    if (!isRpc && !['GET', 'HEAD'].includes(req.method())) calls.push({ name: `${req.method()} ${name}`, args: req.postDataJSON?.() ?? null });
    const no = opts.refuse?.(req.method(), name, url);
    if (no) {
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: typeof no === 'string' ? no : 'Refused by the test' }) });
    }
    if (!isRpc && name === 'squads' && req.method() === 'PATCH') Object.assign(TABLE.squads[0], req.postDataJSON());
    const single = (req.headers()['accept'] || '').includes('pgrst.object');
    const answer = RPC[name];
    let body = isRpc ? ((typeof answer === 'function' ? answer(req.postDataJSON()) : answer) ?? null) : (TABLE[name] ?? []);
    if (name === 'player_match_stats' && url.searchParams.has('red_cards')) body = body.filter(row => row.red_cards > 0);
    if (!isRpc && Array.isArray(body)) {
      for (const [k, v] of url.searchParams) {
        if (v.startsWith('in.(')) {
          const list = inList(v);
          body = body.filter(row => !(k in row) || list.includes(String(row[k])));
          continue;
        }
        const [, op, limit] = v.match(/^([gl]te?)\.(.+)$/) ?? [];
        if (op && !opts.anyDate) body = body.filter(row => !(k in row) || (op[0] === 'g' ? row[k] > limit : row[k] < limit) || (op[2] === 'e' && String(row[k]) === limit));
        if (v === 'is.null') body = body.filter(row => !(k in row) || row[k] == null);
        if (!v.startsWith('eq.')) continue;
        body = body.filter(row => !(k in row) || String(row[k]) === v.slice(3));
      }
    }
    if (Array.isArray(body) && url.searchParams.has('limit')) body = body.slice(0, Number(url.searchParams.get('limit')));
    // The database answers a new row with that row, once it is in.
    if (!isRpc && req.method() === 'POST') body = [req.postDataJSON()].flat().map((row, i) => ({ id: `NEW${i}`, ...row }));
    else if (!isRpc && req.method() !== 'GET' && req.method() !== 'HEAD') body = opts.changed?.(name) ?? body; // the rows it changed
    if (single) body = Array.isArray(body) ? (body[0] ?? null) : body;
    if (single && body === null) {
      return route.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'none' }) });
    }
    const n = Array.isArray(body) ? body.length : 1;
    await route.fulfill({
      status: 200, contentType: 'application/json',
      // Real PostgREST exposes Content-Range cross-origin; counts (`head: true`) read it.
      headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}`, 'access-control-expose-headers': 'Content-Range' },
      body: JSON.stringify(body),
    });
  });
  return calls;
}
