import { useCallback, useEffect, useRef, useState } from 'react';

const SOON = 3_000;       // after the last change
const TRY_AGAIN = 30_000; // after a save that failed

/**
 * Something I edit that saves itself: a moment after the last change, again after a failure, and when I
 * leave the page or switch to another app. One save runs at a time and always sends what is on the screen, so an older version
 * never lands on a newer one. Nothing is saved that I did not change.
 *
 * `save(value, { asked })` answers { ok, error, code }; `asked` is true when I pressed a button for it. With a `code` the server refused it for a reason: trying
 * the same again does not help, so that waits for the next change.
 */
export function useAutoSave(save) {
  const [value, setValue] = useState(null); // null: not loaded yet
  const [state, setState] = useState({ saving: false, savedAt: null, failed: null });
  const now = useRef({ value: null, changes: 0, saved: 0, running: null, timer: null, save, gone: false });
  useEffect(() => { now.current.save = save; }, [save]);

  /** Saves what is new, or all of it when I ask (`always`). Answers how that went. */
  const saveNow = useCallback(async ({ always = false } = {}) => {
    const n = now.current;
    clearTimeout(n.timer);
    while (n.running) await n.running;
    if (n.value === null || (!always && n.saved === n.changes)) return { ok: true };
    const upTo = n.changes;
    if (!n.gone) setState(s => ({ ...s, saving: true }));
    n.running = Promise.resolve(n.save(n.value, { asked: always })).catch(err => ({ ok: false, error: err.message }));
    const result = await n.running;
    n.running = null;
    if (result.ok) n.saved = upTo;
    else if (!result.code && !n.gone) n.timer = setTimeout(saveNow, TRY_AGAIN);
    if (!n.gone) setState(s => ({ saving: false, savedAt: result.ok ? new Date() : s.savedAt, failed: result.ok ? null : result }));
    return result;
  }, []);

  const start = useCallback(first => { now.current.value = first; setValue(first); }, []);

  /** `edit(value)` answers the next value, or the same one when nothing changes. */
  const change = useCallback(edit => {
    const n = now.current;
    const next = edit(n.value);
    if (next === n.value) return;
    n.value = next;
    n.changes += 1;
    setValue(next);
    clearTimeout(n.timer);
    n.timer = setTimeout(saveNow, SOON);
  }, [saveNow]);

  useEffect(() => {
    const n = now.current;
    n.gone = false;
    // A phone often closes a page that is out of sight, without telling it.
    const hidden = () => { if (document.visibilityState === 'hidden') saveNow(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); n.gone = true; saveNow(); };
  }, [saveNow]);

  return { value, start, change, saveNow, ...state };
}
