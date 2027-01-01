import { useMemo, useState } from 'react';
import { useClubhousePeople } from '../../hooks/useClubhousePeople';
import OneTapForm from './OneTapForm';
import { Ci } from './parts';
import { Btn, Chip } from './pieces';

const MIN_STAKE = 10;
const MAX_STAKE = 500;
const MAX_QUESTION = 140;
const TEMPLATES = [
  { key: 'gw',    label: 'Who scores more this matchweek?' },
  { key: 'round', label: 'Loser buys the round' },
  { key: 'group', label: 'Ask the whole clubhouse' },
];

// A new bet, written as a sentence. `oneTap` says which Clubhouses ask everyone with one button; in the others it is a
// duel: I bet … coins that …
export default function BetComposer({ circles, defaultCircleId, defaultOpponentId, userId, balance, onPut, onTable, onRound, onTemplate, oneTap, busy, inputRef }) {
  // Worked out on every render, not once: on a direct visit the clubhouses arrive after this mounts.
  const [pickedCircleId, setCircleId] = useState(null);
  const circleId = [pickedCircleId, defaultCircleId].find(id => id && circles.some(c => c.id === id)) ?? circles[0]?.id ?? null;
  const { people, failed, retry } = useClubhousePeople(circleId);
  const members = useMemo(() => people.filter(m => m.user_id !== userId).sort((a, b) => a.username.localeCompare(b.username)), [people, userId]);
  const [pickedId, setOpponentId] = useState(null);
  const opponentId = [pickedId, defaultOpponentId].find(id => members.some(m => m.user_id === id)) ?? members[0]?.user_id ?? '';
  const [stake, setStake] = useState(50);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const circle = circles.find(c => c.id === circleId);
  const opponent = members.find(m => m.user_id === opponentId);
  const stakeNum = Number(stake) || 0;
  const question = text.trim();

  function check(open) {
    if (!circleId) return 'Pick a clubhouse';
    if (!open && !opponentId) return 'Pick who you are betting';
    if (!question) return 'Say what the bet is';
    if (question.length > MAX_QUESTION) return 'Keep it to 140 characters';
    if (stakeNum < MIN_STAKE || stakeNum > MAX_STAKE) return `Stake between ${MIN_STAKE} and ${MAX_STAKE} coins`;
    if (balance != null && stakeNum > balance) return 'Not enough coins';
    return '';
  }

  async function put(open) {
    const problem = check(open);
    setError(problem);
    if (problem) return;
    const ok = await onPut({ circleId, opponentId: open ? null : opponentId, stakeCoins: stakeNum, question });
    if (ok) setText('');
  }

  const sel = {
    minHeight: 36, padding: '0 8px', borderRadius: 'var(--radius)', border: '1px solid var(--rule)',
    background: 'var(--elev)', color: 'var(--text)', fontSize: 'var(--fs-body)', fontWeight: 600, maxWidth: '100%',
  };

  const unread = failed && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 'var(--fs-label)', color: 'var(--neg)' }}>
      Could not load who is in this Clubhouse. <Btn small onClick={retry}>Try again</Btn>
    </div>
  );

  return (
    <section aria-label="New bet" style={{ background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 'var(--radius)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--text)' }}>New bet</span>
        {circles.length > 1 ? (
          <select aria-label="Clubhouse" value={circleId ?? ''} onChange={e => setCircleId(e.target.value)} className="ffl-input ffl-input--sm" style={{ width: 'auto', maxWidth: '100%' }}>
            {circles.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        ) : (
          <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>in {circle?.name}</span>
        )}
      </div>

      {oneTap(circleId) ? (
        <>
          {unread}
          {/* Never start again once the people are read: somebody may be typing. Only a friend to pick is worth waiting for. */}
          {(!defaultOpponentId || people.length > 0 || failed) && <OneTapForm key={`${circleId}:${defaultOpponentId}`} circleId={circleId} people={people} userId={userId} balance={balance} inputRef={inputRef}
            startWith={members.some(m => m.user_id === defaultOpponentId) ? [defaultOpponentId] : null} onPut={bet => onTable(circleId, bet)}
            onPutRound={bet => onRound(circleId, bet)}>
            <Chip onClick={() => onTemplate('gw', { circleId, opponentId, stakeCoins: stakeNum })}>I outscore a friend this round</Chip>
          </OneTapForm>}
        </>
      ) : (<>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 'var(--fs-body)', color: 'var(--text)' }}>
        <span>I bet</span>
        <select aria-label="Who you are betting" value={opponentId} onChange={e => setOpponentId(e.target.value)} className="ffl-input ffl-input--sm" style={{ width: 'auto', maxWidth: '100%' }}>
          {members.length === 0 && <option value="">nobody yet</option>}
          {members.map(m => <option key={m.user_id} value={m.user_id}>{m.username}</option>)}
        </select>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, ...sel, padding: '0 8px' }}>
          <Ci size="sm" />
          <input aria-label="Stake in coins" type="number" inputMode="numeric" min={MIN_STAKE} max={MAX_STAKE} value={stake}
            onChange={e => setStake(e.target.value)}
            style={{ width: 52, border: 'none', background: 'transparent', color: 'var(--gold-text)', fontWeight: 700, fontSize: 'var(--fs-body)', outline: 'none' }} />
        </span>
        <span>that</span>
      </div>
      {unread}
      <textarea ref={inputRef} aria-label="What the bet is" value={text} maxLength={MAX_QUESTION} rows={2}
        onChange={e => setText(e.target.value)} placeholder="Spurs drop points at home on Saturday"
        className="ffl-input" />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--fs-micro)', color: 'var(--mute)', flexWrap: 'wrap' }}>
        <span className="num">{question.length} / {MAX_QUESTION}</span>
        <span>You settle it · {opponent?.username ?? 'they'} can dispute</span>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {TEMPLATES.filter(t => t.key !== 'group' || circle?.p2p_betting_enabled).map(t => (
          <Chip key={t.key}
            onClick={() => (t.key === 'round' ? setText(prev => (prev ? prev : 'the loser buys the round')) : onTemplate(t.key, { circleId, opponentId, stakeCoins: stakeNum }))}>
            {t.label}
          </Chip>
        ))}
      </div>

      {error && <div role="alert" style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)' }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Btn kind="gold" onClick={() => put(false)} disabled={busy}>Put it to {opponent?.username ?? '…'}</Btn>
        <Btn kind="ghost" onClick={() => put(true)} disabled={busy}>Open it to anyone</Btn>
      </div>
      </>)}
    </section>
  );
}
