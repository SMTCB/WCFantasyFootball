// Stays at the bottom while I choose who swaps with `player`.
export default function SwapBanner({ player, fromBench, onCancel }) {
  return (
    <div
      className="fixed bottom-0 left-0 right-0 lg:left-0 z-[60] px-5 py-3 flex justify-between items-center"
      style={{
        background: 'var(--card)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        borderTop: '2px solid var(--accent)',
        boxShadow: '0 -4px 24px rgba(26,111,168,0.12)',
        paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
      }}
    >
      <div>
        <div className="font-black text-[11px] uppercase tracking-widest" style={{ fontFamily: 'Archivo Black, sans-serif', color: 'var(--accent)' }}>
          {fromBench ? 'Select a starter to replace' : 'Select a bench player to bring on'}
        </div>
        <div className="text-[11px] mt-0.5" style={{ color: 'var(--mute)', fontFamily: 'Archivo, sans-serif' }}>
          Swapping out: {player?.name}
        </div>
      </div>
      <button
        onClick={onCancel}
        className="hit-44 px-4 py-1.5 rounded-sm font-bold uppercase text-[11px] tracking-widest"
        style={{ background: 'var(--elev)', color: 'var(--paper)', border: '1px solid var(--rule)', fontFamily: 'Archivo Black, sans-serif' }}
      >
        Cancel
      </button>
    </div>
  );
}
