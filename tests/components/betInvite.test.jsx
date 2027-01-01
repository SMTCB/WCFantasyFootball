// The page behind a bet link, when the server says no. The way in that works is played in e2e/season/wagers.spec.js.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const answers = vi.hoisted(() => ({}));
const club = vi.hoisted(() => ({}));
const me = vi.hoisted(() => ({}));
const sent = vi.hoisted(() => []);
const counted = vi.hoisted(() => []);
vi.mock('../../src/lib/supabase', () => ({ supabase: { rpc: (name, args) => { sent.push([name, args]); return Promise.resolve(answers[name]); }, from: () => ({ insert: row => { counted.push(row); return Promise.resolve({ error: null }); } }) } }));
vi.mock('../../src/hooks/useAuth', () => ({ useAuth: () => me }));
vi.mock('../../src/context/ClubhouseContext', () => ({ useClubhouseContext: () => club }));

import BetInviteScreen from '../../src/screens/BetInviteScreen';

const open = (address = '/bet/b1') => render(
  <MemoryRouter initialEntries={[address]}>
    <Routes>
      <Route path="/bet/:betId" element={<BetInviteScreen />} />
      <Route path="/bets" element={<p>the bets screen</p>} />
    </Routes>
  </MemoryRouter>,
);
const take = async () => fireEvent.click(await screen.findByRole('button', { name: 'Take the bet' }));

beforeEach(() => {
  sent.length = counted.length = 0;
  Object.assign(me, { user: { id: 'me' }, loading: false });
  Object.assign(club, { refresh: vi.fn(async () => {}), setActiveCircleId: vi.fn() });
  Object.assign(answers, {
    get_bet_invite_preview: { data: { question: 'Who wins?', stake_coins: 50, sender: 'Ben', clubhouse: 'The Pub' } },
    accept_bet_invite: { data: { circle_id: 'c1' } },
    join_p2p_bet: { data: null, error: null },
    answer_p2p_bet: { data: null, error: null },
  });
});
afterEach(cleanup);

describe('a bet link', () => {
  it('says so when I cannot pay for it, and still leads to the Clubhouse I joined', async () => {
    answers.join_p2p_bet = { error: { message: 'INSUFFICIENT_BALANCE' } };
    open();
    await take();
    expect((await screen.findByRole('alert')).textContent).toBe('Not enough coins');
    fireEvent.click(screen.getByRole('button', { name: 'See the bets in The Pub' }));
    expect(await screen.findByText('the bets screen')).toBeTruthy();
  });

  it('does not say the bet is closed when only the connection failed, and I can try again', async () => {
    answers.accept_bet_invite = { error: { message: 'Failed to fetch' } };
    open();
    await take();
    expect((await screen.findByRole('alert')).textContent).toBe('That did not work. Please try again.');
    answers.accept_bet_invite = { data: { circle_id: 'c1' } };
    await take();
    expect(await screen.findByText('the bets screen')).toBeTruthy();
  });

  it('never says the bet is closed when it could not be read', async () => {
    answers.get_bet_invite_preview = { data: null, error: { message: 'Failed to fetch' } };
    open();
    expect(await screen.findByText(/Could not load the bet/)).toBeTruthy();
    expect(screen.queryByText(/no longer open/)).toBeNull();
  });

  it('never takes a bet by itself, whatever the address says: only when I asked for it before signing in', async () => {
    open('/bet/b1?go=1');
    await screen.findByRole('button', { name: 'Take the bet' });
    expect(club.refresh).not.toHaveBeenCalled();
    cleanup();

    me.user = null;
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'I have an account' }));
    cleanup();
    me.user = { id: 'me' };
    open();
    expect(await screen.findByText('the bets screen')).toBeTruthy();
  });

  describe('with the answers on it', () => {
    const calls = name => sent.filter(c => c[0] === name).map(c => c[1]);
    beforeEach(() => { answers.get_bet_invite_preview.data.options = [{ id: 'y', label: 'Yes' }, { id: 'n', label: 'No' }]; });

    it('one tap on an answer and I am in', async () => {
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'No' }));
      expect(await screen.findByText('the bets screen')).toBeTruthy();
      expect(calls('answer_p2p_bet')).toEqual([{ p_bet_id: 'b1', p_option_id: 'n' }]);
      expect(calls('join_p2p_bet')).toEqual([]);
    });

    it('somebody new taps an answer first, and it is still theirs after signing in', async () => {
      me.user = null;
      open();
      const yes = await screen.findByRole('button', { name: 'Yes' });
      expect(screen.queryByRole('button', { name: 'I have an account' })).toBeNull();
      fireEvent.click(yes);
      fireEvent.click(screen.getByRole('button', { name: 'I have an account' }));
      expect(calls('answer_p2p_bet')).toEqual([]);
      cleanup();
      me.user = { id: 'me' };
      open();
      expect(await screen.findByText('the bets screen')).toBeTruthy();
      expect(calls('answer_p2p_bet')).toEqual([{ p_bet_id: 'b1', p_option_id: 'y' }]);
      expect(counted).toEqual([{ event: 'bet_link_taken', props: { signed_in_first: true } }]);
    });
  });
});
