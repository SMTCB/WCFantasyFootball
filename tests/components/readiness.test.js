// What `npm run ready` refuses: a change whose test, document or migration did not move along.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appWithoutTest, brokenLinks, leagueBetsTouched, migrationsLeftOut, notInTheMap, sendsToGitHub } from '../../scripts/lib/readiness.mjs';

describe('ready', () => {
  it('refuses an app change without a test, unless a commit says why', () => {
    const app = ['src/lib/coins.js', 'README.md'];
    expect(appWithoutTest(app, 'fix: coins')).toHaveLength(1);
    expect(appWithoutTest(['supabase/functions/x/index.ts'], '')).toHaveLength(1);
    expect(appWithoutTest(['supabase/migrations/400_x.sql'], '')).toHaveLength(1);
    expect(appWithoutTest(app, 'fix: coins\n\nNo test needed:')).toHaveLength(1);
    expect(appWithoutTest(app, 'refactor: coins\n\nNo test needed: the same code in two files.')).toEqual([]);
    expect(appWithoutTest([...app, 'tests/unit/coins.test.js'], '')).toEqual([]);
    expect(appWithoutTest(['docs/a.md', 'package-lock.json'], '')).toEqual([]);
  });

  it('refuses a migration that the tests or the log do not know', () => {
    const file = ['supabase/migrations/400_x.sql'];
    expect(migrationsLeftOut(file, "'399_y.sql',", '| 1400 |')).toHaveLength(2);
    expect(migrationsLeftOut(file, "'400_x.sql',", '| 400 | what it does |')).toEqual([]);
    expect(migrationsLeftOut(['src/App.jsx'], '', '')).toEqual([]);
  });

  it('refuses a document nobody can find', () => {
    const map = '[a](docs/api/A.md) and [all](docs/playbook/)';
    expect(notInTheMap(['docs/api/A.md', 'docs/playbook/B.md', 'docs/archive/C.md', 'src/x.md'], map)).toEqual([]);
    expect(notInTheMap(['docs/api/NEW.md', 'NEW.md'], map)).toHaveLength(2);
  });

  it('refuses a link that leads nowhere', () => {
    const there = (path) => path === 'docs/b c.md';
    const text = '[1](../b%20c.md#part) [2](https://x.y) [3](#here) `[4](no.md)`';
    expect(brokenLinks('docs/api/a.md', text, there)).toEqual([]);
    expect(brokenLinks('docs/api/a.md', '[1](b.md)', there)).toHaveLength(1);
  });

  it('refuses a change to the league bets, unless a commit names the yes of the owner', () => {
    const league = JSON.parse(readFileSync('docs/blueprint/blueprint.json', 'utf8')).features.find((f) => f.id === 'leaguebets');
    const files = ['src/hooks/useBets.js', 'src/components/league/BetCreatorPanel.jsx', 'src/components/league/admin/PendingBets.jsx', 'supabase/functions/resolve-bets/index.js'];
    for (const file of files) {
      expect(leagueBetsTouched([file], league, () => '', 'fix: bets'), file).toHaveLength(1);
      expect(leagueBetsTouched([file], league, () => '', 'fix: bets\n\nLeague bets may change: the owner said yes, 5 January.')).toEqual([]);
    }
    const sql = (text) => leagueBetsTouched(['supabase/migrations/400_x.sql'], league, () => text, '');
    for (const text of ['CREATE OR REPLACE FUNCTION public.resolve_bet(', 'ALTER TABLE "bet_instances" ADD', "SELECT cron.unschedule('auto-close-bets')"]) expect(sql(text), text).toHaveLength(1);
    // Bets between friends are free, and so is a remark about league bets.
    for (const text of ['CREATE FUNCTION submit_bet_answer(', 'ALTER TABLE p2p_bets ADD', "SELECT cron.unschedule('auto-close-expired-p2p-bets')", '-- like resolve_bet\nSELECT 1']) expect(sql(text), text).toEqual([]);
    const page = (text) => leagueBetsTouched(['src/hooks/useX.js'], league, () => text, '');
    expect(page("supabase.rpc('void_bet', x)")).toHaveLength(1);
    expect(page("rpc('join_p2p_bet', x) // not void_bet")).toEqual([]);
    expect(leagueBetsTouched(['src/hooks/useGroupBets.js', 'src/components/bets/NewBetModal.jsx'], league, () => '', '')).toEqual([]);
  });

  it('looks at a push to GitHub, and leaves other commands alone', () => {
    for (const yes of ['git push -u origin main', 'cd a && git -C /b push', 'git -c x.y=z push origin HEAD']) expect(sendsToGitHub(yes), yes).toBe(true);
    for (const no of ['git stash push -u', 'git status', 'git commit -m "push it"', 'npm run push']) expect(sendsToGitHub(no), no).toBe(false);
  });
});
