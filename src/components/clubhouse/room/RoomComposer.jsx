import { useState } from 'react';
import { Icon } from '../../UiIcons';

const BODY = { fontFamily: 'Archivo, sans-serif' };

// `onSend` answers whether the message went out; the words stay until it did.
export default function RoomComposer({ ready, onSend, onBet }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const canSend = !!text.trim() && !sending && ready; // the Room may still be loading

  async function handleSend(e) {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    if (await onSend(text.trim())) setText('');
    setSending(false);
  }

  return (
    <form onSubmit={handleSend} style={{ padding: '10px 16px', borderTop: '1px solid var(--rule)', display: 'flex', gap: 8, flexShrink: 0 }}>
      <button
        type="button"
        onClick={onBet}
        title="Make a bet"
        aria-label="Make a bet"
        style={{ flexShrink: 0, minWidth: 'var(--tap)', minHeight: 'var(--tap)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 6, color: 'var(--accent)', cursor: 'pointer' }}
      >
        <Icon name="swords" size={20} />
      </button>
      <input
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(e); } }}
        placeholder="Message the Room…"
        aria-label="Message the Room"
        maxLength={2000}
        style={{ flex: 1, padding: '9px 12px', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 6, color: 'var(--paper)', ...BODY, fontSize: 'var(--fs-body)', outline: 'none', minWidth: 0 }}
      />
      <button
        type="submit"
        disabled={!canSend}
        style={{ padding: '9px 14px', minHeight: 'var(--tap)', background: canSend ? 'var(--accent)' : 'var(--mute)', color: 'var(--on-accent)', border: 'none', borderRadius: 6, ...BODY, fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.1em', cursor: canSend ? 'pointer' : 'default', flexShrink: 0 }}
      >
        {sending ? '…' : 'SEND'}
      </button>
    </form>
  );
}
