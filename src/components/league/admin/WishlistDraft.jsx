// The recurring wishlist draft: its mode, its time, who has a list, and running it.
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../../lib/supabase';
import { MODE_LABEL, MODE_HELP, MODE_HELP_LONG, MIN_NOTICE_MS, KICKOFF_BUFFER_MS, fmtDraftTime, toLocalInput, suggestDraftTime, draftErrorMessage } from '../../../lib/wishlistDraft';
import { Icon } from '../../UiIcons';
import { MONO, BODY, btnBase, ghostBtn } from './look';
import { DraftSubmissionTracker } from './DraftSubmissions';

const wlNote = (color = 'var(--mute)') => ({
  padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)',
  fontFamily: BODY, fontSize: 'var(--fs-label)', color, lineHeight: 1.5,
});

const wlLabel = { fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' };

function ModeSegment({ value, onPick, disabled }) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button
        type="button"
        onClick={() => setHelpOpen(true)}
        aria-label="What do Manual, Auto and Disabled mean?"
        style={{
          ...ghostBtn, alignSelf: 'flex-end', width: 26, height: 26, padding: 0,
          fontSize: 'var(--fs-label)', color: 'var(--mute)',
        }}
      >?</button>
      <div style={{ display: 'flex', gap: 4 }}>
        {['manual', 'auto', 'disabled'].map(m => {
          const active = value === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => onPick(m)}
              disabled={disabled}
              aria-pressed={active}
              style={{
                ...ghostBtn, flex: 1, padding: '8px 6px',
                fontSize: 'var(--fs-label)',
                background: active ? 'var(--paper)' : 'transparent',
                color: active ? 'var(--bg)' : 'var(--mute)',
                borderColor: active ? 'var(--paper)' : 'var(--rule)',
                cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
              }}
            >{MODE_LABEL[m].toUpperCase()}</button>
          );
        })}
      </div>
      {helpOpen && createPortal(
        <div role="presentation"
          onClick={() => setHelpOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 'var(--z-modal)', background: 'rgba(0,0,0,.6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--bg)', border: '1px solid var(--rule)', padding: 16,
              maxWidth: 420, width: '100%', maxHeight: '85vh', overflowY: 'auto',
              display: 'flex', flexDirection: 'column', gap: 12,
            }}
          >
            <span style={wlLabel}>Wishlist draft modes</span>
            {['manual', 'auto', 'disabled'].map(m => (
              <div key={m} style={{ fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--paper)' }}>{MODE_LABEL[m].toUpperCase()}</strong>
                <br />{MODE_HELP_LONG[m]}
              </div>
            ))}
            <button type="button" onClick={() => setHelpOpen(false)} style={{ ...btnBase, background: 'var(--paper)', color: 'var(--bg)' }}>Got it</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

// Awaiting-round phase: pre-set next round's Auto time before its window exists.
function NextDraftPicker({ leagueId, nextDraft, lock, setBusy, say, reload }) {
  const [at, setAt] = useState('');
  useEffect(() => {
    if (!nextDraft) return;
    setAt(toLocalInput(nextDraft.preset_at ?? suggestDraftTime({ firstKickoffAt: nextDraft.first_kickoff_at })));
  }, [nextDraft]);
  if (!nextDraft) return null;

  const minLocal = toLocalInput(new Date(Date.now() + MIN_NOTICE_MS).toISOString());
  const maxLocal = nextDraft.latest_at ? toLocalInput(nextDraft.latest_at) : undefined;

  const save = async (iso) => {
    setBusy(true);
    say(null, null);
    try {
      const { data, error } = await supabase.rpc('set_wishlist_next_draft', { p_league_id: leagueId, p_at: iso });
      if (error) throw new Error(error.message);
      if (!data?.ok) { say('err', draftErrorMessage(data)); return; }
      say('ok', iso
        ? `Round ${data.round_number} draft pre-set to ${fmtDraftTime(iso)} (Auto). Managers are told when the round opens.`
        : `Pre-set cleared — round ${data.round_number} follows the league default.`);
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not save the draft time');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={wlLabel}>
        NEXT DRAFT · ROUND {nextDraft.round_number} · AUTO{nextDraft.preset_at ? ` · SET ${fmtDraftTime(nextDraft.preset_at)}` : ''}
      </span>
      <input
        type="datetime-local"
        value={at}
        min={minLocal}
        max={maxLocal}
        onChange={e => setAt(e.target.value)}
        className="ffl-input"
      />
      <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.7 }}>
        {nextDraft.first_kickoff_at
          ? <>KICKOFF · {fmtDraftTime(nextDraft.first_kickoff_at)}<br />LATEST · {fmtDraftTime(nextDraft.latest_at)} · EARLIEST · 6H FROM NOW</>
          : 'No kickoff date yet · earliest 6h from now'}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          disabled={lock || !at}
          onClick={() => save(new Date(at).toISOString())}
          style={{ ...btnBase, flex: 1, background: 'var(--paper)', color: 'var(--bg)', opacity: lock || !at ? 0.5 : 1 }}
        >{nextDraft.preset_at ? 'Update time' : 'Set auto time'}</button>
        {nextDraft.preset_at && (
          <button type="button" disabled={lock} onClick={() => save(null)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CLEAR</button>
        )}
      </div>
    </div>
  );
}

export function WishlistDraftControls({ leagueId, status, members, submitted, reload, commissioner, nextDraft = null }) {
  const [busy, setBusy]             = useState(false);
  const [picked, setPicked]         = useState(null); // mode chosen but not yet applied
  const [autoAt, setAutoAt]         = useState('');
  const [confirmRun, setConfirmRun] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);

  if (!status) {
    return (
      <div style={wlNote()}>
        No completed round yet — the wishlist draft starts after the first matchday.
      </div>
    );
  }

  const { phase, mode, default_mode: defaultMode, round_number: round } = status;
  const hasPendingRound = phase === 'pre_draft' || phase === 'free_market';
  const lock            = busy || commissioner.commLoading;
  const shown           = picked ?? mode;
  const reEnabling      = mode === 'disabled' && picked && picked !== 'disabled';

  const say = (type, text) => commissioner.setCommMsg(type ? { type, text } : null);

  const apply = async (scope, nextMode, scheduledAt = null) => {
    setBusy(true);
    commissioner.setCommMsg(null);
    try {
      const { data, error } = await supabase.rpc('set_wishlist_draft_mode', {
        p_league_id: leagueId,
        p_scope: scope,
        p_mode: nextMode,
        p_scheduled_at: scheduledAt,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) { say('err', draftErrorMessage(data)); return; }
      setPicked(null);
      if (data.changed === false) { say('ok', 'No change.'); return; }
      if (scope === 'default') {
        say('ok', `League default set to ${MODE_LABEL[nextMode]} — applies from the next round.`);
      } else if (nextMode === 'auto') {
        say('ok', `Round ${round}: draft runs ${fmtDraftTime(data.scheduled_at)}. Managers have been notified.`);
      } else if (nextMode === 'manual') {
        say('ok', `Round ${round}: you run the draft from here${status.hard_deadline_at ? ` — it runs automatically ${fmtDraftTime(status.hard_deadline_at)} if you don't` : ''}.`);
      } else {
        say('ok', `Round ${round}: draft disabled — the market is open, first come, first served.`);
      }
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not change the draft setting');
    } finally {
      setBusy(false);
    }
  };

  const reopen = async () => {
    setBusy(true);
    setConfirmReopen(false);
    commissioner.setCommMsg(null);
    try {
      const { data, error } = await supabase.rpc('reopen_wishlist_draft', { p_league_id: leagueId });
      if (error) throw new Error(error.message);
      if (!data?.ok) { say('err', draftErrorMessage(data)); return; }
      say('ok', `Round ${data.round_number} wishlist draft reopened — managers can update their wishlists. Run it from here (latest ${fmtDraftTime(data.hard_deadline_at)}).`);
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not reopen the draft');
    } finally {
      setBusy(false);
    }
  };

  const pickRoundMode = (m) => {
    setConfirmRun(false);
    if (m === mode && m !== 'auto') { setPicked(null); return; }
    if (m === 'auto') {
      setAutoAt(toLocalInput(status.scheduled_at ?? suggestDraftTime({
        firstKickoffAt: status.first_kickoff_at,
      })));
    }
    setPicked(m);
  };

  const runNow = async () => {
    setBusy(true);
    setConfirmRun(false);
    commissioner.setCommMsg(null);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('run-wishlist-draft', {
        body: { league_id: leagueId },
      });
      let res = data;
      if (fnErr) res = (await fnErr.context?.json?.().catch(() => null)) ?? { error: fnErr.message };
      if (res?.ok) {
        say('ok', res.running_elsewhere
          ? `Round ${round} draft is already running — the market opens when it finishes.`
          : `Round ${round} draft done — squads updated and the market is open.`);
      } else {
        say('err', draftErrorMessage(res));
      }
      await reload();
    } catch (e) {
      say('err', e.message || 'Could not run the draft');
    } finally {
      setBusy(false);
    }
  };

  const minLocal = toLocalInput(new Date(Date.now() + MIN_NOTICE_MS).toISOString());
  const maxLocal = status.first_kickoff_at
    ? toLocalInput(new Date(new Date(status.first_kickoff_at).getTime() - KICKOFF_BUFFER_MS).toISOString())
    : undefined;
  const submittedCount = submitted ? members.filter(m => submitted.has(m.user_id)).length : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* ── This round ─────────────────────────────────────────────── */}
      <span style={wlLabel}>ROUND {round} · THIS ROUND</span>

      {phase === 'running' && (
        <div style={wlNote('var(--gold)')}><Icon name="hourglass" /> The draft is running — the market opens as soon as it finishes.</div>
      )}

      {phase === 'awaiting_round' && (
        <div style={wlNote()}>
          The last draft has run and round {round} isn&apos;t set up yet — it opens once the current round
          finishes, as <strong style={{ color: 'var(--paper)' }}>{MODE_LABEL[defaultMode]}</strong>. Change the league default below to alter that,
          or pre-set an Auto draft time here.
        </div>
      )}

      {phase === 'awaiting_round' && (
        <NextDraftPicker
          leagueId={leagueId}
          nextDraft={nextDraft}
          lock={lock}
          setBusy={setBusy}
          say={say}
          reload={reload}
        />
      )}

      {phase === 'awaiting_round' && (
        confirmReopen ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={wlNote('var(--warn)')}>
              Holds another wishlist draft before this round&apos;s first kickoff. The market closes for everyone
              (trades stay allowed) until you run the draft. Managers keep only the targets they don&apos;t own yet.
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" disabled={lock} onClick={reopen} style={{ ...btnBase, flex: 1, background: 'var(--gold)', color: 'var(--bg)' }}>Confirm — reopen draft</button>
              <button type="button" disabled={lock} onClick={() => setConfirmReopen(false)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CANCEL</button>
            </div>
          </div>
        ) : (
          <button type="button" disabled={lock} onClick={() => setConfirmReopen(true)} style={{ ...ghostBtn, width: '100%', opacity: lock ? 0.5 : 1 }}>
            Reopen wishlist draft (extra draft this round)
          </button>
        )
      )}

      {hasPendingRound && (
        <>
          <ModeSegment value={shown} onPick={pickRoundMode} disabled={lock} />
          <div style={wlNote()}>{MODE_HELP[shown]}</div>

          {status.first_kickoff_at ? (
            <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.7 }}>
              KICKOFF · {fmtDraftTime(status.first_kickoff_at)}
              {status.hard_deadline_at && <><br />SAFETY NET · {fmtDraftTime(status.hard_deadline_at)} (KICKOFF − 8H)</>}
            </div>
          ) : (
            <div style={wlNote('var(--warn)')}>
              No kickoff date for round {round} yet, so the 8h safety net isn&apos;t set. Run the draft yourself or schedule it.
            </div>
          )}

          {reEnabling && status.transfers_in_window > 0 && (
            <div style={wlNote('var(--warn)')}>
              {status.transfers_in_window} transfer(s) were already made in the free market — they stand. Wishlist
              targets that are now owned get skipped and the draft moves to each manager&apos;s next pick. The market
              locks again until the draft runs (trades stay allowed).
            </div>
          )}
          {picked === 'disabled' && (
            <div style={wlNote('var(--warn)')}>
              Disabling opens the market right away — first come, first served. Wishlists are kept.
            </div>
          )}

          {shown === 'auto' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={wlLabel}>
                DRAFT RUNS AT{status.scheduled_at && picked !== 'auto' ? ` · ${fmtDraftTime(status.scheduled_at)}` : ''}
              </span>
              {picked === 'auto' && (
                <input
                  type="datetime-local"
                  value={autoAt}
                  min={minLocal}
                  max={maxLocal}
                  onChange={e => setAutoAt(e.target.value)}
                  className="ffl-input"
                />
              )}
            </div>
          )}

          {picked ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                disabled={lock || (picked === 'auto' && !autoAt)}
                onClick={() => apply('round', picked, picked === 'auto' ? new Date(autoAt).toISOString() : null)}
                style={{ ...btnBase, flex: 1, background: 'var(--paper)', color: 'var(--bg)', opacity: lock ? 0.5 : 1 }}
              >
                {picked === 'auto' ? (mode === 'auto' ? 'Update time' : 'Set auto') : `CONFIRM ${MODE_LABEL[picked].toUpperCase()}`}
              </button>
              <button type="button" disabled={lock} onClick={() => setPicked(null)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CANCEL</button>
            </div>
          ) : mode === 'auto' && (
            <button type="button" disabled={lock} onClick={() => pickRoundMode('auto')} style={{ ...ghostBtn, width: '100%' }}>Change time</button>
          )}
        </>
      )}

      {/* ── Run now ─────────────────────────────────────────────────── */}
      {phase === 'pre_draft' && !picked && (
        status.run_requested_at ? (
          <div style={wlNote('var(--gold)')}>Run requested — it will finish within a few minutes.</div>
        ) : confirmRun ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={wlNote('var(--warn)')}>
              Runs the draft now with the wishlists submitted so far
              {submittedCount !== null && members.length > 0 ? ` (${submittedCount}/${members.length})` : ''}, then
              opens the market. This can&apos;t be undone.
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" disabled={lock} onClick={runNow} style={{ ...btnBase, flex: 1, background: 'var(--gold)', color: 'var(--bg)' }}>CONFIRM — RUN NOW ↯</button>
              <button type="button" disabled={lock} onClick={() => setConfirmRun(false)} style={{ ...ghostBtn, flex: '0 0 auto' }}>CANCEL</button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={lock}
            onClick={() => setConfirmRun(true)}
            style={{ ...btnBase, width: '100%', background: 'var(--gold)', color: 'var(--bg)', opacity: lock ? 0.5 : 1 }}
          >{busy ? 'Running…' : 'RUN DRAFT NOW ↯'}</button>
        )
      )}

      {/* ── Submissions ─────────────────────────────────────────────── */}
      {phase !== 'free_market' && members.length > 0 && submitted !== null && (
        <DraftSubmissionTracker members={members} submitted={submitted} />
      )}

      {/* ── League default ──────────────────────────────────────────── */}
      <span style={{ ...wlLabel, marginTop: 4 }}>League default · from next round</span>
      <ModeSegment value={defaultMode} onPick={(m) => { if (m !== defaultMode) apply('default', m); }} disabled={lock} />
    </div>
  );
}
