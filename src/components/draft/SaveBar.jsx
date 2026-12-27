/** The big button at the bottom, with the line above it that says whether my list is saved. */
export default function SaveBar({ savedAt, failed, saving, empty, label, onSubmit }) {
  return (
    <>
      {(savedAt || failed) && (
        <div role="status" className={`px-4 py-1.5 text-center text-[length:var(--fs-micro)] font-bold ${failed ? 'text-[var(--danger)]' : 'text-[var(--mute)]'}`}>
          {failed
            ? (failed.code && failed.error) || 'Not saved yet. Trying again. Keep this page open.'
            : `Saved ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
        </div>
      )}
      <div className="bg-[var(--card)] border-t border-[var(--rule)] px-4 py-4">
        <button
          onClick={onSubmit}
          disabled={empty || saving}
          className="w-full py-3.5 text-[length:var(--fs-micro)] font-black rounded transition-all disabled:opacity-30 disabled:cursor-not-allowed active:scale-95"
          style={empty ? { background: 'var(--elev)', color: 'var(--mute)' } : { background: 'var(--positive)', color: 'var(--on-accent)' }}
        >
          {saving ? 'Saving...' : label}
        </button>
      </div>
    </>
  );
}
