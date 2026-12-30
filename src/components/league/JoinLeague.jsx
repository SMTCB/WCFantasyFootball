// Joining a league with its code: the form, and the page of a league I am not in yet.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { MONO, DISPLAY } from './HubConstants';

const REASONS = {
  LEAGUE_NOT_FOUND:     'No league found with that code — check the spelling.',
  ALREADY_MEMBER:       "You're already in this league.",
  LEAGUE_FULL:          'This league is full.',
  INSUFFICIENT_BALANCE: "Not enough coins for this league's entry fee.",
};

/** `onJoined(leagueId)` runs after the server let me in. */
export function JoinForm({ initialCode = '', onJoined, style }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const length = code.trim().length;

  const join = async (e) => {
    e.preventDefault();
    if (length < 4) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: failed } = await supabase.rpc('join_league_by_code', { p_code: code.trim().toUpperCase() });
      // A refusal comes in data.error, not as an error of the call.
      const why = failed ? (failed.message || 'UNKNOWN') : data?.error;
      if (why) {
        const known = Object.keys(REASONS).find(k => why.includes(k));
        setError(known ? REASONS[known] : 'Something went wrong — please try again.');
        return;
      }
      await onJoined(data?.league_id);
    } catch (err) {
      console.error('[JoinForm]', err);
      setError('Something went wrong — please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={style}>
      <form onSubmit={join} style={{ display: 'flex', width: '100%' }}>
        <input
          type="text"
          aria-label="Invite code"
          value={code}
          onChange={e => {
            const next = e.target.value.toUpperCase();
            setCode(next);
            setError(next.trim().length > 0 && next.trim().length < 4 ? 'Codes are 6+ characters' : '');
          }}
          placeholder="XXXXXX"
          maxLength={8}
          style={{
            flex: 1, minWidth: 0, padding: '11px 16px',
            background: 'var(--card)', color: 'var(--paper)',
            border: `1px solid ${error ? 'rgba(240,58,58,0.5)' : 'var(--rule)'}`, borderRight: 'none',
            fontSize: 'var(--fs-body)', fontFamily: MONO, fontWeight: 700, outline: 'none',
          }}
        />
        <button type="submit" disabled={busy || length < 4} className="ffl-btn ffl-btn--gold ffl-btn--md" style={{ fontFamily: MONO, fontSize: 'var(--fs-micro)', flexShrink: 0 }}>
          {busy ? '…' : 'Join →'}
        </button>
      </form>
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 'var(--fs-label)', color: 'var(--danger)', fontFamily: MONO }}>{error}</div>}
    </div>
  );
}

/** A page with one message. `back` is where its last button leads. */
export function Notice({ eyebrow, title, body, back = { to: '/league', label: 'My Leagues' }, children }) {
  const navigate = useNavigate();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--bg)', color: 'var(--paper)', padding: 24, textAlign: 'center' }}>
      {eyebrow && <div className="fk-eyebrow" style={{ marginBottom: 10 }}>{eyebrow}</div>}
      <div style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: 'var(--fs-title)', letterSpacing: '-0.02em', marginBottom: 10, maxWidth: 480 }}>{title}</div>
      <div style={{ fontSize: 'var(--fs-body)', color: 'var(--mute)', maxWidth: 420 }}>{body}</div>
      {children}
      <button
        onClick={() => navigate(back.to)}
        style={{ marginTop: 28, background: 'none', border: 'none', color: 'var(--mute)', fontFamily: MONO, fontSize: 'var(--fs-micro)', cursor: 'pointer' }}
      >
        ← Back to {back.label}
      </button>
    </div>
  );
}

/** Everyone in the Clubhouse sees its leagues, but only members have a team in them. */
export function JoinGate({ league, onJoined }) {
  return (
    <Notice eyebrow="Join To Continue" title={league.name || 'This league'} body="You're not a member of this league yet — join with the code below to build your squad and use the transfer market.">
      <JoinForm initialCode={league.join_code ?? ''} onJoined={onJoined} style={{ width: '100%', maxWidth: 360, marginTop: 28 }} />
    </Notice>
  );
}

export function LeagueGone() {
  return <Notice title="This league isn't available" body="It may have been removed, or you're not a member. If you have an invite code, join from My Leagues." />;
}
