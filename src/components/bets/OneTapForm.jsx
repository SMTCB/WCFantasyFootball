// A new bet as one sentence and one button. Everything else has a default, in one line that opens.
import { useMemo, useState } from 'react';
import { useNextKickOff } from '../../hooks/useNextKickOff';
import { betError, stakeWords } from '../../lib/betText';
import { answersOf, COINS, MAX_QUESTION, READY_MADE, startForm, summary, toBet } from '../../lib/oneTapBet';
import { CheckDot, MemberAvatar, PickerRow } from './parts';
import { Btn, Chip } from './pieces';

function Choice({ on, onClick, children }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      style={{
        minHeight: 'var(--tap)', padding: '0 14px', borderRadius: 100, cursor: 'pointer', fontSize: 'var(--fs-label)', fontWeight: 600,
        background: on ? 'var(--gold)' : 'var(--elev)', color: on ? 'var(--on-accent)' : 'var(--text)', border: `1px solid ${on ? 'var(--gold)' : 'var(--rule)'}`,
      }}>{children}</button>
  );
}

function Group({ label, inline, children }) {
  return (
    <div role="group" aria-label={label} style={inline && { display: 'flex', alignItems: 'center', gap: '6px 10px', flexWrap: 'wrap' }}>
      <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: inline ? 0 : 6 }}>{label}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{children}</div>
    </div>
  );
}

/**
 * `people` are the members of the Clubhouse, `bet` what to start with. `onPut(bet)` may refuse by throwing; the text then stays.
 * `startWith` are friends to pick at once. `put` are the coins I have in this bet already, `children` the ready-made bets that open another form.
 */
export default function OneTapForm({ circleId, people, userId, balance, bet, put, label = 'Put it on the table', onPut, inputRef, startWith, children }) {
  const [form, setForm] = useState(() => startForm(bet ?? { people: startWith }));
  const [open, setOpen] = useState(!!startWith);
  const [other, setOther] = useState(!COINS.includes(form.coins)); // a number of coins of my own
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const kickoff = useNextKickOff(circleId);
  const friends = useMemo(() => people.filter(p => p.user_id !== userId).sort((a, b) => a.username.localeCompare(b.username)), [people, userId]);
  const nameOf = id => friends.find(f => f.user_id === id)?.username;
  const set = more => { setForm(f => ({ ...f, ...more })); setError(''); };
  const answers = answersOf(form);

  async function send() {
    const { problem, bet: made } = toBet(form, { kickoff, balance, put });
    setError(problem ?? '');
    if (problem) return;
    setBusy(true);
    try {
      await onPut(made);
      if (!bet) setForm(startForm());
      setOpen(false);
    } catch (e) {
      setError(betError(e.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <textarea ref={inputRef} aria-label="What the bet is" value={form.question} maxLength={MAX_QUESTION} rows={2}
        onChange={e => set({ question: e.target.value })} placeholder="Does Dan arrive on time on Sunday?" className="ffl-input" style={{ minHeight: 62 }} />

      {!bet && !form.question && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '6px 0', margin: '-6px 0' }}>
          {READY_MADE.map(r => <Chip key={r.question} onClick={() => set(r)}>{r.question}</Chip>)}
          {children}
        </div>
      )}

      {answers ? answers.length > 0 && (
        <Group label="Your answer, or decide later" inline>
          {answers.map(a => <Choice key={a} on={form.mine === a} onClick={() => set({ mine: form.mine === a ? null : a })}>{a}</Choice>)}
        </Group>
      ) : (
        <input aria-label="Your answer" value={form.mine ?? ''} onChange={e => set({ mine: e.target.value })} placeholder="Your answer, or decide later" className="ffl-input" />
      )}

      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ minHeight: 'var(--tap)', padding: 0, background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontSize: 'var(--fs-label)', color: 'var(--text2)' }}>
        {summary(form, { nameOf, kickoff })} <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{open ? 'Done' : 'Change'}</span>
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, borderLeft: '2px solid var(--rule)', paddingLeft: 12 }}>
          {friends.length > 0 && (
            <>
              <Group label="For whom">
                <Choice on={!form.people} onClick={() => set({ people: null })}>The whole Clubhouse</Choice>
                <Choice on={!!form.people} onClick={() => set({ people: form.people ?? [] })}>Some friends, or one</Choice>
              </Group>
              {form.people && friends.map((f, i) => {
                const on = form.people.includes(f.user_id);
                return (
                  <PickerRow key={f.user_id} selected={on} onClick={() => set({ people: on ? form.people.filter(id => id !== f.user_id) : [...form.people, f.user_id] })}>
                    <MemberAvatar username={f.username} index={i} />
                    <span style={{ flex: 1, fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 600 }}>{f.username}</span>
                    <CheckDot selected={on} />
                  </PickerRow>
                );
              })}
            </>
          )}

          <Group label="Answers">
            {[['yesno', 'Yes or no'], ['own', 'Your own'], ['typed', 'Everyone types']].map(([key, words]) => (
              <Choice key={key} on={form.answers === key} onClick={() => set({ answers: key, mine: null })}>{words}</Choice>
            ))}
          </Group>
          {form.answers === 'own' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
              {form.own.map((o, i) => (
                <input key={i} aria-label={`Answer ${i + 1}`} value={o} maxLength={80} placeholder={`Answer ${i + 1}`} className="ffl-input"
                  onChange={e => set({ own: form.own.map((x, n) => (n === i ? e.target.value : x)), mine: null })} />
              ))}
              {form.own.length < 8 && <Btn small onClick={() => set({ own: [...form.own, ''] })}>+ Another answer</Btn>}
            </div>
          )}

          <Group label="Coins each">
            {COINS.map(n => <Choice key={n} on={!other && form.coins === n} onClick={() => { setOther(false); set({ coins: n }); }}>{n ? n : 'None, just to be right'}</Choice>)}
            <Choice on={other} onClick={() => setOther(true)}>Other</Choice>
            {other && <input aria-label="How many coins" type="number" inputMode="numeric" min={0} max={500} value={form.coins}
              onChange={e => set({ coins: Number(e.target.value) })} className="ffl-input" style={{ width: 88 }} />}
          </Group>

          <Group label="Closes">
            <Choice on={form.closes === 'day' || (form.closes === 'kickoff' && !kickoff)} onClick={() => set({ closes: 'day' })}>In 24 hours</Choice>
            {kickoff && <Choice on={form.closes === 'kickoff'} onClick={() => set({ closes: 'kickoff' })}>At the next kick-off</Choice>}
            <Choice on={form.closes === 'time'} onClick={() => set({ closes: 'time' })}>Another time</Choice>
            {form.closes === 'time' && <input aria-label="Closes at" type="datetime-local" value={form.time} onChange={e => set({ time: e.target.value })} className="ffl-input ffl-input--sm" />}
          </Group>
        </div>
      )}

      {error && <div role="alert" style={{ fontSize: 'var(--fs-label)', color: 'var(--neg)' }}>{error}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Btn kind="gold" onClick={send} disabled={busy}>{label}</Btn>
        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>
          {form.mine?.trim() ? `You are in: ${stakeWords(form.coins)}` : 'You are in once you answer'} · you say how it ended, the others agree
        </span>
      </div>
    </div>
  );
}
