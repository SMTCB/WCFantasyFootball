// @vitest-environment node
// What WhatsApp and other chats show of a bet link: middleware.js puts the bet in the page they read, api/bet-picture.js draws it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import middleware from '../../middleware.js';
import { GET } from '../../api/bet-picture.js';
import { betMessage } from '../../src/lib/betText';
import { readFileSync } from 'node:fs';

const ID = '4c1e0000-0000-4000-8000-000000000001';
const APP = readFileSync('index.html', 'utf8');
const WHATSAPP = 'WhatsApp/2.23.20.0';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 WhatsApp/2.23.20.0';

let bet, asked, login;
beforeEach(() => {
  login = false;
  bet = { bet_id: ID, question: 'Is Dan late on Sunday?', stake_coins: 50, sender: 'Ana', clubhouse: 'The Pub', options: [{ label: 'Yes' }, { label: 'No' }] };
  asked = [];
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public');
  vi.stubEnv('MAINTENANCE_MODE', '');
  vi.stubGlobal('fetch', vi.fn(async (to, sent) => {
    asked.push(String(to));
    if (String(to) === 'https://app.test/index.html') return new Response(login && !new Headers(sent.headers).get('cookie')?.includes('in=1') ? 'Please sign in' : APP);
    if (bet === 'down') throw new Error('no connection');
    expect(JSON.parse(sent.body)).toEqual({ p_bet_id: ID });
    return Response.json(bet);
  }));
  return () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); };
});
const visit = (agent = WHATSAPP, path = `/bet/${ID}`) => middleware(new Request(`https://app.test${path}`, { headers: { 'user-agent': agent } }));
const said = (html, name) => html.match(new RegExp(`<meta property="${name}" content="([^"]*)"`))?.[1];

describe('a bet link in a chat', () => {
  it('shows the question, who asks it and its own picture, in place of the general ones', async () => {
    const html = await (await visit()).text();
    expect(said(html, 'og:title')).toBe('Is Dan late on Sunday?');
    expect(said(html, 'og:description')).toBe('Ana asks The Pub. Tap to answer.');
    expect(said(html, 'og:image')).toBe(`https://app.test/api/bet-picture?bet=${ID}`);
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    expect(html).toContain('<div id="root">'); // still the app, should a person ever get it
  });

  it('gives people the app itself, and asks nothing for them', async () => {
    expect(await visit(IPHONE)).toBeUndefined();
    expect(await visit('')).toBeUndefined();
    expect(await visit(WHATSAPP, '/home')).toBeUndefined();
    expect(await visit(WHATSAPP, '/bet/1%27;drop')).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('falls back to the general picture when the bet is not open any more or cannot be read', async () => {
    for (bet of [null, 'down']) {
      expect(await visit()).toBeUndefined();
      const picture = await GET(new Request(`https://app.test/api/bet-picture?bet=${ID}`));
      expect([picture.status, picture.headers.get('location')]).toEqual([302, 'https://app.test/brand/clubhouse-link-preview.png']);
    }
  });

  it('cannot be used to put something else in the page', async () => {
    bet.question = '"><script>alert(1)</script> $& it\'s';
    const html = await (await visit()).text();
    expect(html).not.toContain('<script>alert');
    expect(said(html, 'og:title')).toBe('&#34;&#62;&#60;script&#62;alert(1)&#60;/script&#62; $&#38; it&#39;s');
  });

  it('also works on a preview of the site, which asks for a login', async () => {
    login = true;
    const answer = await middleware(new Request(`https://app.test/bet/${ID}`, { headers: { 'user-agent': WHATSAPP, cookie: 'in=1' } }));
    expect(said(await answer.text(), 'og:title')).toBe('Is Dan late on Sunday?');
  });

  it('stays closed with the rest of the site while that is under maintenance', async () => {
    vi.stubEnv('MAINTENANCE_MODE', 'true');
    expect((await visit()).status).toBe(503);
    expect(asked).toEqual([]);
  });
});

describe('the picture of a bet', () => {
  const draw = async () => {
    const answer = await GET(new Request(`https://app.test/api/bet-picture?bet=${ID}`));
    const png = Buffer.from(await answer.arrayBuffer());
    return { type: answer.headers.get('content-type'), size: [png.readUInt32BE(16), png.readUInt32BE(20)], kb: png.length / 1024 };
  };
  it('is drawn for any bet, small enough for a chat', async () => {
    const long = { question: 'Who of us '.repeat(14), options: Array.from({ length: 8 }, (_, i) => ({ label: `A rather long answer ${i}` })) };
    for (const other of [{}, long, { question: 'Cake? 🍰🇵🇹', options: null, sender: null }]) {
      Object.assign(bet, other);
      const picture = await draw();
      expect(picture).toMatchObject({ type: 'image/png', size: [1200, 630] });
      expect(picture.kb).toBeLessThan(300);
    }
    expect(asked.every(to => to.startsWith('https://db.test'))).toBe(true); // nothing of a bet goes to anybody else
  });
});

describe('the message with a bet link', () => {
  it('says the bet, the answers, the coins and when it closes', () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 1, 12) });
    expect(betMessage({ ...bet, ends_at: new Date(2027, 0, 3, 20) })).toMatch(/^Is Dan late on Sunday\?\nYes or No · 50 coins · closes Sunday.*(8|20):00/);
    expect(betMessage({ ...bet, ends_at: new Date(2027, 1, 14, 20) })).toMatch(/closes .*14/);
    expect(betMessage({ question: 'Who wins?', options: null, stake_coins: 0, ends_at: null })).toBe('Who wins?\nSay what you think · just to be right');
    expect(betMessage({ ...bet, options: ['Dan', 'Ana', 'Rui'].map(label => ({ label })) })).toContain('Dan, Ana or Rui');
    vi.useRealTimers();
  });
});
