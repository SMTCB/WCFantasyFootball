// My team before the first signing. The market sheet is handed in as `children`.
import { useState } from 'react';
import { Icon } from '../UiIcons';

export default function EmptySquad({ budgetLeft, budgetLow, onOpenMarket, children }) {
  const [mobileTab,  setMobileTab]  = useState('pitch');
  const [desktopTab, setDesktopTab] = useState('pitch');
  const EMPTY_TABS_MOBILE  = [
    { id: 'pitch',  label: '⚽ PITCH'  },
    { id: 'squad',  label: <><Icon name="clipboard" /> LIST</>   },
    { id: 'status', label: <><Icon name="warning" /> STATUS</> },
  ];
  const EMPTY_TABS_DESKTOP = [
    { id: 'pitch', label: 'Pitch'  },
    { id: 'list',  label: 'List'   },
    { id: 'status',label: 'Status' },
  ];
  return (
    <>
      {/* ── Sticky header ─────────────────────────────────────────── */}
      <div
        className="sticky top-0 z-40 flex items-center justify-between pl-5 pr-6 lg:pr-5 py-3"
        style={{ background: 'var(--card)', borderLeft: '4px solid var(--sport-marker, var(--accent))', borderBottom: '1px solid var(--rule)' }}
      >
        <div>
          <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)',  }}>
            Tactical Sheet
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-title)', color: 'var(--text)', lineHeight: 1.05, letterSpacing: '-0.01em' }}>
              My Squad
            </div>
          </div>
        </div>
        <div className="text-right">
          <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)',  }}>Budget</div>
          <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-heading)', color: budgetLow ? 'var(--danger)' : 'var(--accent)', lineHeight: 1 }}>
            €{budgetLeft}M
          </div>
        </div>
      </div>

      {/* ── Mobile tab strip ──────────────────────────────────────── */}
      <div className="lg:hidden flex" style={{ borderBottom: '1px solid var(--rule)', background: 'var(--card)' }}>
        {EMPTY_TABS_MOBILE.map(tab => (
          <button
            key={tab.id}
            onClick={() => setMobileTab(tab.id)}
            className="flex-1 py-2.5 text-center transition-all relative"
            style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', color: mobileTab === tab.id ? 'var(--accent)' : 'var(--mute)', background: 'transparent' }}
          >
            {tab.label}
            {mobileTab === tab.id && <div className="absolute bottom-0 left-0 right-0 h-[2px]" style={{ background: 'var(--accent)' }} />}
          </button>
        ))}
      </div>

      {/* ── Desktop tab strip ─────────────────────────────────────── */}
      <div className="hidden lg:flex shrink-0" style={{ borderBottom: '1px solid var(--rule)', background: 'var(--card)' }}>
        {EMPTY_TABS_DESKTOP.map(tab => (
          <button
            key={tab.id}
            onClick={() => setDesktopTab(tab.id)}
            className="relative px-6 py-3 text-[11px] font-black uppercase tracking-widest transition-all"
            style={{ fontFamily: 'Archivo Black, sans-serif', color: desktopTab === tab.id ? 'var(--accent)' : 'var(--mute)', background: 'transparent' }}
          >
            {tab.label}
            {desktopTab === tab.id && <div className="absolute bottom-0 left-0 right-0 h-[2px]" style={{ background: 'var(--accent)' }} />}
          </button>
        ))}
      </div>

      {/* ── No-squad message ─────────────────────────────────────── */}
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-6 gap-4">
        <div className="text-[13px] font-black uppercase tracking-widest mb-2" style={{ color: 'var(--mute)', fontFamily: 'Archivo Black, sans-serif' }}>
          No Squad Built Yet
        </div>
        <p style={{ color: 'var(--mute)', fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', textAlign: 'center', maxWidth: 280, lineHeight: 1.6 }}>
          Head to the Transfer Market to sign players and build your squad.
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
          <button onClick={onOpenMarket} style={{ padding: '10px 22px', background: 'var(--gold)', color: 'var(--bg)', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', cursor: 'pointer', border: 'none' }}>
            Transfer Market →
          </button>
        </div>
      </div>
      {children}
    </>
  );
}
