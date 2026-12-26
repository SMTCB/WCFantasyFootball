// Small building blocks of the League admin tab: headings, cards, switches, messages.
import { useState } from 'react';
import { CHIPS } from '../../../lib/chips';
import { MONO, BODY, helpBtnStyle } from './look';

// ── Inlined from HubShared (TDZ-safe copies) ─────────────────────────────────
export function HubSectionLabel({ label, sub, tone = 'var(--accent)', right, helpBtn }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', borderBottom: '1px solid var(--rule)', background: 'var(--card)', flexShrink: 0 }}>
      <span style={{ width: 3, height: 14, background: tone, flexShrink: 0 }} />
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{label}</span>
      {helpBtn}
      {sub && <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>· {sub}</span>}
      <span style={{ flex: 1 }} />
      {right}
    </div>
  );
}

export function MgrTag({ mono = '???', hue = '#8B95A1', size = 18, dim = false }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: size + 10, height: size, padding: '0 4px', background: dim ? 'transparent' : `${hue}18`, border: `1px solid ${hue}${dim ? '44' : '66'}`, color: hue, fontFamily: MONO, fontSize: size <= 16 ? 9 : 10, fontWeight: 600, lineHeight: 1, flexShrink: 0 }}>{mono}</span>
  );
}

export function WizField({ label, sub, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{label}</span>
        {sub && <span style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>{sub}</span>}
      </div>
      {children}
    </div>
  );
}

// Toggle switch (on/off control with a label)
export function ToggleSwitch({ checked, onChange, disabled, labelOn, labelOff }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      disabled={disabled}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        width: '100%', background: 'transparent', border: 'none', padding: 0,
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
      }}
    >
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: checked ? 'var(--positive)' : 'var(--mute)' }}>
        {checked ? labelOn : labelOff}
      </span>
      <span style={{
        position: 'relative', width: 44, height: 24, borderRadius: 12, flexShrink: 0,
        background: checked ? 'var(--positive)' : 'var(--bg)',
        border: `1px solid ${checked ? 'var(--positive)' : 'var(--rule)'}`,
        transition: 'background 0.15s ease',
      }}>
        <span style={{
          position: 'absolute', top: 2, left: checked ? 22 : 2,
          width: 18, height: 18, borderRadius: '50%',
          background: checked ? 'var(--bg)' : 'var(--mute)',
          transition: 'left 0.15s ease',
        }} />
      </span>
    </button>
  );
}

export function ChipsSwitches({ chipsDisabled, toggleChip, disabled }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {CHIPS.map(chip => {
        const on = !chipsDisabled.includes(chip.id);
        return (
          <div key={chip.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>
              <strong>{chip.name}</strong> <span style={{ color: 'var(--mute)' }}>· {chip.badge}</span>
            </span>
            <ToggleSwitch
              checked={on}
              onChange={() => toggleChip(chip, !on)}
              disabled={disabled}
              labelOn={`${chip.name} available`}
              labelOff={`${chip.name} hidden`}
            />
          </div>
        );
      })}
    </div>
  );
}

// Lifecycle operation card
export function LifecycleOp({ title, status, statusTone = 'var(--mute)', sub, when, children, primary }) {
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--rule)', display: 'flex', flexDirection: 'column', minHeight: 240, flex: 1 }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--rule)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 3, height: 12, background: statusTone, flexShrink: 0 }} />
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{title}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: statusTone }}>● {status}</span>
      </div>
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
        {sub && <span style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>{sub}</span>}
        {children}
        {when && (
          <div style={{ marginTop: 'auto', padding: '6px 8px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.4 }}>
            <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>When to run · </span>
            {when}
          </div>
        )}
        {primary}
      </div>
    </div>
  );
}

// ── MobLifecycleCard: collapsible with 14px side gutters (matches brand spec) ──
export function MobLifecycleCard({ title, status, tone, children, when, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--rule)', borderLeft: `3px solid ${tone}`, margin: '0 14px' }}>
      <button onClick={() => setOpen(!open)} style={{ background: 'transparent', border: 0, padding: '12px 14px', width: '100%', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{title}</span>
          <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: tone }}>● {status}</span>
        </div>
        <span style={{ color: 'var(--mute)', fontFamily: MONO, fontSize: 'var(--fs-label)' }}>{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div style={{ padding: '4px 14px 14px', display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--rule)' }}>
          {children}
          {when && (
            <div style={{ padding: '6px 8px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.4 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>When · </span>{when}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Slim section header (matches brand MobSection) ─────────────────────────────
export function MobSectionHeader({ label, sub, tone, onHelp }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 18px 6px' }}>
      <span style={{ width: 3, height: 12, background: tone, flexShrink: 0 }} />
      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>{label}</span>
      {onHelp && (
        <button onClick={onHelp} style={helpBtnStyle} title="How does this work?">?</button>
      )}
      {sub && <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>· {sub}</span>}
    </div>
  );
}

// Feedback message
export function CommMsg({ msg, onDismiss }) {
  if (!msg) return null;
  const ok = msg.type === 'ok';
  return (
    <div style={{
      margin: '12px 16px 0', padding: '10px 14px',
      background: ok ? 'rgba(34,197,94,.08)' : 'rgba(239,68,68,.08)',
      border: `1px solid ${ok ? 'rgba(34,197,94,.3)' : 'rgba(239,68,68,.3)'}`,
      color: ok ? 'var(--positive)' : 'var(--danger)',
      fontFamily: BODY, fontSize: 'var(--fs-label)',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    }}>
      <span>{msg.text}</span>
      <button onClick={onDismiss} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', opacity: 0.6, fontSize: 'var(--fs-body)' }}>✕</button>
    </div>
  );
}
