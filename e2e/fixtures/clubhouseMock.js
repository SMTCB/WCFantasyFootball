// A fixed Clubhouse for the Clubhouse screen's tests: three leagues, four people, one notice of each
// kind. Every Supabase REST call is answered from here. Options: `owner` (false: I am a member),
// `alone` (only me), `leagues` (what is played here), `clubs` (more Clubhouses of mine),
// `rows` (extra tables), `answers` (what an RPC returns, or a function of its arguments),
// `refuse(name)` (true makes that call fail, a text is what the server says) and `slow` (names whose answer waits for `release`).
export const ME = '00000000-0000-0000-0000-000000000000';
export const CLUB = 'TEST_C1';

const club = (id, name, more = {}) => ({
  id, name, invite_code: `${id}-CODE`, is_public: false, p2p_betting_enabled: true,
  created_by: ME, created_at: '2026-11-01T00:00:00Z', archived: false, archived_at: null, ...more,
});
const PEOPLE = [
  { user_id: 'u2', role: 'member', username: 'Priya', joined_at: '2026-11-05T12:00:00Z' },
  { user_id: ME, role: 'owner', username: 'demo', joined_at: '2026-11-01T12:00:00Z' },
  { user_id: 'u3', role: 'member', username: 'Tom', joined_at: '2026-11-09T12:00:00Z' },
];
export const LEAGUES = {
  football: [{ id: 'L1', name: 'TEST_Sunday', format: 'Classic' }, { id: 'L0', name: 'TEST_Last year', format: 'Draft', finished: true }],
  f1: [{ id: 'P1', name: 'TEST_Grid' }],
  tennis: [{ id: 'B1', name: 'TEST_Court' }],
};
const table = (id, ...points) => points.map(([user_id, name, total_points, rank]) => ({ league_id: id, user_id, rank, total_points, users: { username: name } }));

export async function mockClubhouse(page, { owner = true, alone = false, leagues = LEAGUES, clubs = [], rows = {}, answers = {}, refuse = () => false, slow = [] } = {}) {
  const calls = [];
  let release;
  const released = new Promise(ok => { release = ok; });
  const circles = [club(CLUB, 'TEST_Club'), ...clubs.map(([id, name]) => club(id, name, { created_at: '2026-10-01T00:00:00Z' }))];
  const people = alone ? PEOPLE.filter(p => p.user_id === ME) : PEOPLE;
  const TABLE = {
    circle_members: circles.flatMap(c => people.map(p => ({
      ...p, role: p.user_id === ME ? (owner ? 'owner' : 'member') : (!owner && p.user_id === 'u2' ? 'owner' : 'member'),
      circle_id: c.id, circles: c, users: { username: p.username },
    }))),
    league_members: table('L1', ['u2', 'Priya', 430, 1], [ME, 'demo', 412, 2], ['u3', 'Tom', 388, 3]),
    p2p_bet_participants: [['u2', true], ['u2', true], ['u2', false], [ME, false]].map(([user_id, is_winner]) => ({ user_id, is_winner })),
    users: PEOPLE.map(p => ({ id: p.user_id, username: p.username })),
    ...rows,
  };
  const RPC = {
    get_clubhouse_competitions: leagues,
    get_circle_feed: [],
    get_circle_meta_standings: [{ user_id: 'u2', trophy_count: 4 }],
    get_paddock_leaderboard: [{ user_id: ME, display_name: 'demo', total_points: 90, rank: 1 }, { user_id: 'u3', display_name: 'Tom', total_points: 77, rank: 2 }],
    get_player_box_leaderboard: [{ user_id: ME, display_name: 'demo', total_points: 0, rank: 1 }],
    update_circle_settings: a => {
      const c = circles.find(x => x.id === a.p_circle_id);
      for (const [k, v] of [['name', a.p_name], ['is_public', a.p_is_public], ['p2p_betting_enabled', a.p_p2p_enabled], ['archived', a.p_archived]]) if (v !== null) c[k] = v;
      return { ok: true };
    },
    kick_circle_member: a => { TABLE.circle_members = TABLE.circle_members.filter(m => m.user_id !== a.p_user_id); return { ok: true }; },
    ...answers,
  };
  await page.route(/\/rest\/v1\//, async route => {
    const req = route.request();
    const url = new URL(req.url());
    const [, isRpc, name] = url.pathname.match(/\/rest\/v1\/(rpc\/)?([^/?]+)/);
    if (isRpc || !['GET', 'HEAD'].includes(req.method())) calls.push({ name: isRpc ? name : `${req.method()} ${name}`, args: req.postDataJSON?.() ?? null });
    if (slow.includes(name)) await released;
    const no = refuse(name, req.method(), req.postDataJSON?.() ?? null);
    if (no) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: no === true ? 'Refused by the test' : no }) });
    const answer = RPC[name];
    let body = isRpc ? ((typeof answer === 'function' ? answer(req.postDataJSON()) : answer) ?? null) : (TABLE[name] ?? []);
    if (!isRpc) {
      for (const [k, v] of url.searchParams) if (v.startsWith('eq.')) body = body.filter(r => !(k in r) || String(r[k]) === v.slice(3));
    }
    if ((req.headers()['accept'] || '').includes('pgrst.object')) body = Array.isArray(body) ? (body[0] ?? null) : body;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}); // the page may be gone
  });
  return { calls, release, sent: name => calls.filter(c => c.name === name).map(c => c.args) };
}
