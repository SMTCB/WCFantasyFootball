/**
 * BetInviteScreen — public page behind a bet invite link (/bet/:betId).
 * Shows the bet and who sent it before login. One tap joins the Clubhouse, puts the
 * coins down and opens the question: signed-out visitors go through /auth and come
 * back here to finish. `onTaken`: they are in, so the welcome steps can go.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { useClubhouseContext } from '../context/ClubhouseContext';
import { track } from '../lib/analytics';
import { betError } from '../lib/betText';
import BrandMark from '../components/BrandMark';

// The bet somebody chose to take before signing in. Not in the address: then a link could spend a friend's coins.
const CHOSEN = 'takeBetAfterSignIn';

const button = { minHeight: 'var(--tap)', borderRadius: 'var(--radius)', border: '1px solid var(--rule)', background: 'transparent', color: 'var(--text2)' };
const goldButton = { ...button, border: 'none', background: 'var(--gold-text)', color: 'var(--on-accent)', fontWeight: 600 };

export default function BetInviteScreen({ onTaken }) {
  const { betId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { refresh, setActiveCircleId } = useClubhouseContext();
  const [bet, setBet] = useState(undefined); // undefined = loading, null = no longer open, 'failed' = not read
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState(false); // in the Clubhouse, but the bet itself was refused
  const [picked, setPicked] = useState(null); // the answer a visitor tapped, before signing in
  const autoTried = useRef(false);

  useEffect(() => {
    let alive = true;
    supabase.rpc('get_bet_invite_preview', { p_bet_id: betId }).then(({ data, error: err }) => {
      if (alive) setBet(err ? 'failed' : (data ?? null));
    });
    return () => { alive = false; };
  }, [betId]);

  // `answer` is the option they tapped; without one they are in first and answer on the next screen.
  const take = async answer => {
    setBusy(true); setError('');
    const { data, error: err } = await supabase.rpc('accept_bet_invite', { p_bet_id: betId });
    if (err || data?.error) {
      setError(data?.error ? betError(data.error) : 'That did not work. Please try again.');
      setBusy(false);
      return;
    }
    const { error: refused } = answer
      ? await supabase.rpc('answer_p2p_bet', { p_bet_id: betId, p_option_id: answer })
      : await supabase.rpc('join_p2p_bet', { p_bet_id: betId });
    track('bet_link_taken', { signed_in_first: autoTried.current }); // joined with it, also when the bet itself is refused below
    await refresh(); // the new Clubhouse, or the next screen says I have none
    setActiveCircleId(data.circle_id);
    onTaken?.('bet_link');
    if (refused && !refused.message.startsWith('ALREADY_JOINED')) {
      setError(betError(refused.message));
      setJoined(true);
      setBusy(false);
      return;
    }
    navigate(answer ? '/bets' : `/bets?bet=${betId}`, { replace: true });
  };

  const signIn = tab => {
    sessionStorage.setItem(CHOSEN, [betId, picked].filter(Boolean).join(' '));
    navigate(`/auth?${tab}redirect=${encodeURIComponent(`/bet/${betId}`)}`);
  };

  // Back from sign-in/sign-up: take it, as they asked.
  useEffect(() => {
    const chosen = sessionStorage.getItem(CHOSEN)?.split(' ');
    if (autoTried.current || authLoading || !user || !bet?.question || !chosen || chosen[0] !== betId) return;
    autoTried.current = true;
    sessionStorage.removeItem(CHOSEN);
    take(chosen[1]);
  }, [authLoading, user, bet]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 420, background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <BrandMark theme="light" scale={1} />
        {bet === undefined && <div style={{ color: 'var(--mute)' }}>Loading the bet…</div>}
        {bet === 'failed' && (
          <>
            <div style={{ color: 'var(--text)', fontWeight: 600 }}>Could not load the bet. Check your connection.</div>
            <button onClick={() => window.location.reload()} style={button}>Try again</button>
          </>
        )}
        {bet === null && (
          <>
            <div style={{ color: 'var(--text)', fontWeight: 600 }}>This bet is no longer open.</div>
            <button onClick={() => navigate('/')} style={button}>Go to Clubhouse</button>
          </>
        )}
        {bet?.question && (
          <>
            <div style={{ color: 'var(--mute)', fontSize: 'var(--fs-label)' }}>
              {bet.sender ?? 'A friend'} invited you to a bet in {bet.clubhouse}
            </div>
            <div style={{ color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-body)', lineHeight: 1.4 }}>{bet.question}</div>
            <div style={{ color: 'var(--text2)', fontSize: 'var(--fs-label)' }}>
              {bet.stake_coins ? `${bet.stake_coins} coins to take it` : 'No coins, just to be right'}
              {bet.ends_at ? ` · closes ${new Date(bet.ends_at).toLocaleString()}` : ''}
            </div>
            {error && <div role="alert" style={{ color: 'var(--neg)', fontSize: 'var(--fs-label)' }}>{error}</div>}
            {bet.options && !joined && !authLoading && (
              <div role="group" aria-label="Your answer" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {bet.options.map(o => (
                  <button key={o.id} aria-pressed={user ? undefined : picked === o.id} disabled={busy} onClick={() => (user ? take(o.id) : setPicked(o.id))}
                    style={{ ...(user || picked === o.id ? goldButton : button), flex: 1, minWidth: 90, padding: '0 14px' }}>{o.label}</button>
                ))}
              </div>
            )}
            {!user && !authLoading && (!bet.options || picked) && (
              <>
                <div style={{ color: 'var(--text2)', fontSize: 'var(--fs-label)' }}>New here? You start with 500 free coins.</div>
                <button onClick={() => signIn('tab=signup&')} style={goldButton}>Create an account and take the bet</button>
                <button onClick={() => signIn('')} style={button}>I have an account</button>
              </>
            )}
            {user && !joined && !bet.options && <button onClick={() => take()} disabled={busy} style={{ ...goldButton, opacity: busy ? 0.6 : 1 }}>{busy ? 'Taking the bet…' : 'Take the bet'}</button>}
            {joined && <button onClick={() => navigate('/bets', { replace: true })} style={button}>See the bets in {bet.clubhouse}</button>}
          </>
        )}
      </div>
    </div>
  );
}
