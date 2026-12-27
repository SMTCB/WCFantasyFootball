import { useState } from 'react';
import { Icon } from '../../UiIcons';

function timeAgoFT(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 2)  return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `há ${hrs} h`;
  return `há ${Math.floor(hrs / 24)} d`;
}

// ── Emoji reaction strip ───────────────────────────────────────────────────────
export function ReactionStrip({
  sectionKey, toggleReaction, getReactionCounts, isMyReaction, EMOJIS,
  ftInk, ftRule, ftMute, ftMono,
}) {
  const counts = getReactionCounts(sectionKey);
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap',
      paddingTop: 10, marginTop: 12,
      borderTop: `1px solid ${ftRule}`,
    }}>
      {EMOJIS.map(emoji => {
        const count = counts[emoji] ?? 0;
        const mine  = isMyReaction(sectionKey, emoji);
        return (
          <button className="hit-44"
            key={emoji}
            onClick={() => toggleReaction(sectionKey, emoji)}
            title={mine ? `Retirar ${emoji}` : `Reagir ${emoji}`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 3,
              padding: '2px 8px',
              border: mine ? `1.5px solid ${ftInk}` : `1px solid ${ftRule}`,
              background: mine ? '#E4DFCE' : 'transparent',
              cursor: 'pointer',
              transition: 'border-color .1s, background .1s',
            }}
          >
            <span style={{ fontSize: 'var(--fs-body)', lineHeight: 1 }}>{emoji}</span>
            {count > 0 && (
              <span style={{ fontFamily: ftMono, fontSize: 'var(--fs-micro)', color: mine ? ftInk : ftMute }}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ── Letters to the Editor panel ────────────────────────────────────────────────
export function LettersPanel({
  sectionKey, addComment, getComments, deleteComment,
  members, currentUserId, isOwner,
  ftInk, ftRule, ftMute, ftMono, ftSerif,
}) {
  const [open,    setOpen]    = useState(false);
  const [draft,   setDraft]   = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const letters = getComments(sectionKey);

  const usernameFor = (userId) => members?.find(m => m.user_id === userId)?.username ?? 'antigo membro';

  const handleSend = async () => {
    if (!draft.trim() || sending) return;
    setSending(true);
    const { error } = await addComment(sectionKey, draft.trim());
    setSending(false);
    setProblem(error ? 'A carta não foi enviada. Tenta de novo.' : '');
    if (!error) setDraft('');
  };

  const handleDelete = async (id) => {
    const { error } = await deleteComment(id);
    setProblem(error ? 'A carta não foi apagada. Tenta de novo.' : '');
  };

  return (
    <div style={{ marginTop: 8 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          background: 'none', border: 'none', padding: 0, cursor: 'pointer',
          display: 'inline-flex', alignItems: 'center', gap: 5,
          fontFamily: ftMono, fontSize: 'var(--fs-micro)', letterSpacing: '.16em', color: ftMute,
        }}
      >
        <span><Icon name="mail" /></span>
        <span>
          {letters.length > 0
            ? `${letters.length} CARTA${letters.length !== 1 ? 'S' : ''}`
            : 'ESCREVER UMA CARTA'}
        </span>
        <span style={{ fontSize: 'var(--fs-micro)' }}>{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div style={{ marginTop: 10 }}>
          {/* Existing letters */}
          {letters.length > 0 && (
            <div style={{
              display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14,
              paddingLeft: 12, borderLeft: `3px solid ${ftRule}`,
            }}>
              {letters.map(l => (
                <div key={l.id}>
                  <span style={{ fontFamily: ftSerif, fontStyle: 'italic', fontSize: 'var(--fs-label)', color: ftInk, lineHeight: 1.4 }}>
                    "{l.text}"
                  </span>
                  <span style={{ fontFamily: ftMono, fontSize: 'var(--fs-micro)', color: ftMute, marginLeft: 8 }}>
                    — {usernameFor(l.user_id)} · {timeAgoFT(l.created_at)}
                  </span>
                  {(l.user_id === currentUserId || isOwner) && (
                    <button
                      onClick={() => handleDelete(l.id)}
                      aria-label="Apagar"
                      className="hit-44"
                      title="Apagar"
                      style={{
                        marginLeft: 6, background: 'none', border: 'none',
                        cursor: 'pointer', color: ftMute, fontSize: 'var(--fs-micro)', padding: 0,
                        lineHeight: 1, verticalAlign: 'middle',
                      }}
                    >✕</button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Compose */}
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              placeholder="A tua carta ao diretor… (140 caracteres)"
              value={draft}
              onChange={e => setDraft(e.target.value.slice(0, 140))}
              maxLength={140}
              onKeyDown={e => { if (e.key === 'Enter') handleSend(); }}
              style={{
                flex: 1, minWidth: 0,
                fontFamily: ftSerif, fontSize: 'var(--fs-label)',
                border: `1px solid ${ftRule}`, background: 'transparent',
                padding: '5px 8px', color: ftInk, outline: 'none',
              }}
            />
            <button
              onClick={handleSend}
              disabled={!draft.trim() || sending}
              style={{
                flexShrink: 0,
                fontFamily: ftMono, fontSize: 'var(--fs-micro)', letterSpacing: '.14em',
                padding: '0 10px',
                background: !draft.trim() ? 'transparent' : ftInk,
                color: !draft.trim() ? ftMute : '#F2EEE5',
                border: `1px solid ${!draft.trim() ? ftRule : ftInk}`,
                cursor: !draft.trim() ? 'not-allowed' : 'pointer',
              }}
            >
              {sending ? '…' : 'ENVIAR →'}
            </button>
          </div>
          <div style={{ fontFamily: ftMono, fontSize: 'var(--fs-micro)', color: ftMute, marginTop: 3 }}>
            {140 - draft.length} caracteres restantes
          </div>
          {problem && <div role="alert" style={{ fontSize: 'var(--fs-label)', color: 'var(--danger)', marginTop: 6 }}>{problem}</div>}
        </div>
      )}
    </div>
  );
}
