// One bet: as a card when it waits on me, as a row in the other lists. Entries come from lib/betList.
import Card from '../ui/Card';
import { HEAD } from './look';
import { Stake } from './parts';
import { Btn, DeadlineBar, Empty, Faces, ScoreLine, Tag } from './pieces';

function BetRow({ entry, circleName, showCircle, selected, busy, onOpen, onAct }) {
  const buttons = entry.actions?.map(a => <Btn key={a.label} kind={a.kind} small onClick={() => onAct(a.does, entry.item, a.chosen)} disabled={busy}>{a.label}</Btn>);
  const many = buttons?.length > 1; // on a phone they get their own line: next to the bet they leave it no room
  return (
    <div role="group" aria-label={entry.sentence} className="flex-wrap sm:flex-nowrap" style={{
      display: 'flex', gap: 10, alignItems: 'flex-start', padding: '11px 14px',
      borderTop: '1px solid var(--rule)', background: selected ? 'var(--gbg)' : 'transparent',
    }}>
      <Faces names={entry.faces} />
      <button type="button" onClick={onOpen} aria-label={`Open the conversation about: ${entry.sentence}`}
        style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}>
        <div style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--text)', lineHeight: 1.35, overflowWrap: 'anywhere' }}>{entry.sentence}</div>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 2, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Stake coins={entry.stake} />
          <span>· {entry.sub}</span>
          {showCircle && circleName && <span>· {circleName}</span>}
        </div>
        {entry.totals && <ScoreLine totals={entry.totals} theirName={entry.other} />}
      </button>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '45%' }}>
        {entry.tag && <Tag tone={entry.tag.tone}>{entry.tag.label}</Tag>}
        {entry.amount != null && (
          <span className="num" style={{ ...HEAD, fontSize: 'var(--fs-label)', color: entry.amount > 0 ? 'var(--pos)' : entry.amount < 0 ? 'var(--neg)' : 'var(--mute)' }}>
            {entry.amount > 0 ? '+' : ''}{entry.amount}
          </span>
        )}
        {!many && buttons}
      </div>
      {many && <div className="basis-full sm:basis-auto sm:max-w-[45%]" style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{buttons}</div>}
    </div>
  );
}

export function MoveCard({ entry, circleName, showCircle, busy, onTalk, onAct }) {
  return (
    <div role="group" aria-label={entry.sentence} style={{
      background: 'var(--card)', border: '1px solid var(--rule)', borderLeft: '3px solid var(--gold)',
      borderRadius: 'var(--radius)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10,
      minWidth: 0, scrollSnapAlign: 'start',
    }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <Faces names={entry.faces} />
        <div style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>
          {entry.lead}{showCircle && circleName ? ` · ${circleName}` : ''}
        </div>
        <Stake coins={entry.stake} />
      </div>
      <div style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--text)', lineHeight: 1.35, overflowWrap: 'anywhere' }}>{entry.sentence}</div>
      {entry.note && <div style={{ fontSize: 'var(--fs-label)', color: 'var(--text2)' }}>{entry.note}</div>}
      <DeadlineBar from={entry.from} to={entry.deadline} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {entry.actions.map(a => <Btn key={a.label} kind={a.kind} onClick={() => onAct(a.does, entry.item, a.chosen)} disabled={busy}>{a.label}</Btn>)}
        <Btn kind="link" onClick={onTalk}>Talk</Btn>
      </div>
    </div>
  );
}

/** A list of rows, or `empty` when there are none. The other props go to every row. */
export function BetRows({ entries, empty, circleName, activeKey, onOpen, ...row }) {
  if (!entries.length) return empty ? <Empty>{empty}</Empty> : null;
  return (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      <div style={{ marginTop: -1 }}>
        {entries.map(e => (
          <BetRow key={e.key} entry={e} circleName={circleName(e.circleId)} selected={e.key === activeKey} onOpen={() => onOpen(e)} {...row} />
        ))}
      </div>
    </Card>
  );
}
