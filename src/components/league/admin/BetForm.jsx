// The parts of the "Create bet" form: kind of bet, match, and the answers people can pick.
import { Glyph } from '../../UiIcons';
import ErrorState from '../../ui/ErrorState';
import { BET_GROUPS, BET_TYPES } from '../../../lib/leagueBets';
import { DISPLAY, MONO, fmtKickoff } from './look';

const small = { fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' };
const chosenLook = on => ({ background: on ? 'rgba(0,196,232,0.1)' : 'var(--elev)', border: `1px solid ${on ? 'rgba(0,196,232,0.4)' : 'var(--rule)'}` });

export const Step = ({ children }) => <div style={{ ...small, marginBottom: 8 }}>{children}</div>;
export const Named = ({ label, children }) => (
  <label style={{ display: 'block' }}>
    <div style={{ ...small, marginBottom: 5 }}>{label}</div>
    {children}
  </label>
);
export const Rows = ({ n = 3 }) => (
  <div role="status" aria-label="Loading" aria-busy="true" className="space-y-2" style={{ padding: '16px 0' }}>
    {Array.from({ length: n }, (_, i) => <div key={i} className="ffl-skeleton ffl-skeleton--row" />)}
  </div>
);

export function TypePicker({ onPick, openGroups, onToggleGroup }) {
  return (
    <div>
      <Step>1 · Select bet type</Step>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {BET_GROUPS.map(group => {
          const types = BET_TYPES.filter(t => t.category === group.key);
          const open = openGroups.has(group.key);
          return (
            <div key={group.key}>
              <button
                onClick={() => onToggleGroup(group.key)}
                aria-expanded={open}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '8px 10px', background: 'var(--elev)', cursor: 'pointer',
                  border: '1px solid var(--rule)', borderBottom: open ? 'none' : '1px solid var(--rule)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ fontSize: 'var(--fs-label)' }}><Glyph g={group.icon} /></span>
                  <span style={{ ...small, color: group.color }}>{group.label}</span>
                  <span style={small}>{types.length} types</span>
                </div>
                <span style={small}>{open ? '−' : '+'}</span>
              </button>
              {open && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 2, border: '1px solid var(--rule)', borderTop: 'none', padding: 4, background: 'rgba(0,0,0,0.2)' }}>
                  {types.map(t => (
                    <button key={t.slug} onClick={() => onPick(t)} style={{ padding: '8px 6px', textAlign: 'center', cursor: 'pointer', background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 2 }}>
                      <div style={{ fontSize: 'var(--fs-body)', marginBottom: 3 }}><Glyph g={t.icon} /></div>
                      <div style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-label)', color: 'var(--paper)', letterSpacing: '-0.01em', lineHeight: 1.3 }}>{t.label}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PickedType({ type, onChange }) {
  const { color } = BET_GROUPS.find(g => g.key === type.category);
  return (
    <div>
      <Step>1 · BET TYPE</Step>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--elev)', border: `1px solid ${color}44`, borderLeft: `3px solid ${color}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 'var(--fs-body-lg)' }}><Glyph g={type.icon} /></span>
          <div>
            <div style={{ fontFamily: DISPLAY, fontSize: 'var(--fs-body)', color, letterSpacing: '-0.01em' }}>{type.label}</div>
            <div style={{ ...small, marginTop: 2 }}>{type.category}</div>
          </div>
        </div>
        <button className="hit-44" onClick={onChange} style={{ ...small, background: 'none', border: 'none', cursor: 'pointer', padding: '4px 8px' }}>Change ×</button>
      </div>
    </div>
  );
}

const club = on => ({ fontFamily: DISPLAY, fontSize: 'var(--fs-label)', color: on ? 'var(--accent)' : 'var(--paper)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });

export function MatchPicker({ round, match, onPick, required, onRetry }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ ...small, marginBottom: 6 }}>{required ? 'SELECT MATCH (REQUIRED)' : 'SELECT MATCH (OPTIONAL — scopes this bet)'}</div>
      {round.status === 'loading' ? <Rows />
        : round.status === 'failed' ? <ErrorState title="The matches could not be loaded" onRetry={onRetry} />
          : !round.matches.length ? <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', padding: '16px 0', textAlign: 'center' }}>No scheduled matches available</div>
            : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
                {!required && <div style={{ ...small, marginBottom: 2 }}>Optional — select to scope this bet to a specific match</div>}
                {round.matches.map(m => {
                  const on = match?.id === m.id;
                  return (
                    <button key={m.id} aria-pressed={on} onClick={() => onPick(on ? null : m)} style={{ width: '100%', padding: '9px 11px', textAlign: 'left', cursor: 'pointer', borderRadius: 3, ...chosenLook(on) }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1, minWidth: 0 }}>
                          <span style={club(on)}>{m.home_team}</span>
                          <span style={{ ...small, flexShrink: 0 }}>vs</span>
                          <span style={club(on)}>{m.away_team}</span>
                        </div>
                        {on && <span style={{ color: 'var(--accent)', fontSize: 'var(--fs-body)', flexShrink: 0 }}>✓</span>}
                      </div>
                      <div style={{ ...small, marginTop: 2 }}>{fmtKickoff(m.kickoff_at)}</div>
                    </button>
                  );
                })}
              </div>
            )}
    </div>
  );
}

export function LinePicker({ line, onLine }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ ...small, marginBottom: 5 }}>Line</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="number" aria-label="Line" value={line} onChange={e => onLine(e.target.value)} step="0.5" min="0" className="ffl-input ffl-input--sm" style={{ width: 90, textAlign: 'center' }} />
        <div style={{ display: 'flex', gap: 4 }}>
          {['0.5', '1.5', '2.5', '3.5', '4.5'].map(v => (
            <button className="hit-44" key={v} aria-pressed={line === v} onClick={() => onLine(v)}
              style={{
                padding: '5px 9px', fontFamily: MONO, fontSize: 'var(--fs-label)', cursor: 'pointer', borderRadius: 2,
                background: line === v ? 'rgba(201,168,76,0.18)' : 'var(--elev)',
                border: `1px solid ${line === v ? 'rgba(201,168,76,0.5)' : 'var(--rule)'}`,
                color: line === v ? 'var(--gold-text)' : 'var(--mute)',
              }}
            >{v}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OwnWords({ words, onWords }) {
  const set = (i, text) => onWords(words.map((w, n) => (n === i ? text : w)));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ ...small, marginBottom: 2 }}>TYPE UP TO 6 OPTIONS (at least 2 required)</div>
      {words.map((text, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...small, width: 14, textAlign: 'right', flexShrink: 0 }}>{i + 1}</span>
          <input type="text" value={text} onChange={e => set(i, e.target.value)} placeholder={`Option ${i + 1}…`} className="ffl-input ffl-input--sm" style={{ flex: 1 }} />
          {text.trim() && <button onClick={() => set(i, '')} aria-label={`Clear option ${i + 1}`} style={{ ...small, background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px' }}>×</button>}
        </div>
      ))}
    </div>
  );
}

export function AnswersPreview({ answers }) {
  if (!answers.length) return null;
  return (
    <div style={{ marginTop: 8, padding: '8px 10px', background: 'rgba(0,196,232,0.05)', border: '1px solid rgba(0,196,232,0.18)', borderRadius: 3 }}>
      <div style={{ ...small, color: 'var(--accent)', marginBottom: 5 }}>OPTIONS ({answers.length}):</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {answers.map(a => <span key={a.key} style={{ ...small, color: 'var(--paper)', padding: '3px 7px', background: 'var(--elev)', border: '1px solid var(--rule)', borderRadius: 2 }}>{a.label}</span>)}
      </div>
    </div>
  );
}
