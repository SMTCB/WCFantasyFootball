// The cards with the season controls, as shown on a computer.
import useConfirmDialog from '../../../hooks/useConfirmDialog';
import { CHIPS } from '../../../lib/chips';
import { MONO, BODY, btnBase, helpBtnStyle } from './look';
import { HubSectionLabel, ToggleSwitch, LifecycleOp, ChipsSwitches } from './parts';
import { DraftSubmissionTracker } from './DraftSubmissions';
import { useFreeTransferWindow, useFreeTransfersConfig, useChipsConfig, useRelaxationFormulaConfig } from './useLeagueSettings';
import { WishlistDraftControls } from './WishlistDraft';
import { H2HCalendarSection } from './DuelCalendar';
import { isWishlistDraftLeague, useWishlistDraftAdmin, wishlistCardStatus } from './useDrafts';

// Lifecycle operations (Zone C)
export function LifecycleOps({ commissioner, leagueId, tournamentId, league = null, onHelp, draftMembers = [], draftSubmissions = null }) {
  const {
    commLoading,
    windowOpensAt, setWindowOpensAt,
    windowClosesAt, setWindowClosesAt,
    windowTransfers, setWindowTransfers,
    openTransferWindow, closeTransferWindow,
    draftDeadline, setDraftDeadline, setLeagueDraftDeadline,
    triggerDraftAllocation,
    scoreFixtureId, setScoreFixtureId, triggerScores,
    archiveLeague, unarchiveLeague,
  } = commissioner;

  const { wishlistStatus, wishlistMembers, wishlistSubmitted, wishlistNextDraft, reloadWishlist } = useWishlistDraftAdmin(leagueId, league);
  const wlCard = wishlistCardStatus(wishlistStatus);

  // Deadline-controlled = league belongs to a tournament with matchday_deadlines
  // (WC/cup leagues). Manual-controlled = EPL/season leagues with no tournamentId,
  // always governed by transfer_windows.
  //
  // NOTE: do NOT derive this from `windowType` (get_transfer_window_status's
  // window_type) — that field reflects the *currently active window's* type
  // ('unlimited' during an emergency window, 'standard'/'cup_group'/etc. for a
  // manual transfer_windows row, 'matchday' only on the deadline fallback path
  // when no manual/emergency row is active). A deadline-controlled league still
  // IS deadline-controlled while an emergency window is open — in fact that's
  // exactly when the commissioner needs to see the EMERGENCY TRANSFERS toggle.
  const isDeadlineControlled = !!tournamentId;

  // Allocation state
  const now = new Date();
  const deadlinePassed = league?.draft_deadline && new Date(league.draft_deadline) <= now;
  const allocationDone = league?.cup_phase && league.cup_phase !== 'pre_cup';

  // Free transfer window state — emergency "open the market mid-matchday" toggle.
  // Shared with the mobile layout via useFreeTransferWindow.
  const { activeFreeWindow, openFreeWindow, closeFreeWindow, freeWindowDialog } = useFreeTransferWindow(leagueId, commissioner);
  const [askConfirm, confirmDialog] = useConfirmDialog();
  // Free transfers config — lifts per-round cap while window is open (Classic leagues only).
  const { freeTransfers, toggleFreeTransfers } = useFreeTransfersConfig(leagueId, commissioner);
  const { chipsDisabled, toggleChip } = useChipsConfig(leagueId, commissioner);
  const { relaxationEnabled, relaxationLocked, relaxationTier, toggleRelaxation } = useRelaxationFormulaConfig(leagueId, commissioner);

  // AUDIT-58-A3: derive live status labels for the LifecycleOp cards.
  // Deadline-controlled leagues: show open (override) when manually opened, AUTO-MANAGED otherwise.
  const twStatus  = isDeadlineControlled
                  ? (league?.transfers_open ? 'Open (override)' : 'Auto-managed')
                  : league?.transfers_open ? 'OPEN' : 'CLOSED';
  const twTone    = isDeadlineControlled
                  ? (league?.transfers_open ? 'var(--positive)' : 'var(--warn)')
                  : league?.transfers_open ? 'var(--positive)' : 'var(--danger)';

  const draftStatus = !league?.draft_deadline ? 'Not set'
                    : allocationDone          ? 'ALLOCATED'
                    : deadlinePassed          ? 'Deadline passed'
                    :                           'Deadline set';
  const draftTone   = !league?.draft_deadline ? 'var(--mute)'
                    : allocationDone          ? 'var(--positive)'
                    : deadlinePassed          ? 'var(--warn)'
                    :                           'var(--positive)';

  const handleCloseNow = () => {
    askConfirm({
      title: 'Close the transfer window?',
      body: 'This stops all in-progress transfers immediately.',
      confirmLabel: 'Close window',
      onConfirm: closeTransferWindow,
    });
  };

  const handleRunAllocation = () => {
    askConfirm({
      title: 'Run squad allocation?',
      body: 'This allocates squads for all managers. It cannot be undone without a manual reset.',
      confirmLabel: 'Run allocation',
      slideToConfirm: true,
      onConfirm: triggerDraftAllocation,
    });
  };

  const handleArchiveToggle = () => {
    if (league?.archived) { unarchiveLeague(); return; }
    askConfirm({
      title: 'Archive this league?',
      body: 'Scoring, matchday sync, and draft jobs will stop running for it until you reactivate. Nothing is deleted.',
      confirmLabel: 'Archive',
      onConfirm: archiveLeague,
    });
  };

  const opBtnStyle = (bg, color = 'var(--bg)') => ({
    ...btnBase, width: '100%', background: commLoading ? 'var(--elev)' : bg,
    color: commLoading ? 'var(--mute)' : color,
    cursor: commLoading ? 'not-allowed' : 'pointer', fontSize: 'var(--fs-label)',
  });

  // Compact inline action button — sits beside an input, replaces full-width CTAs
  const compactBtn = (color, disabled) => ({
    background: 'transparent',
    border: `1px solid ${disabled ? 'var(--rule)' : color}`,
    color: disabled ? 'var(--mute)' : color,
    fontFamily: MONO, fontSize: 'var(--fs-label)',
    padding: '0 14px', cursor: disabled ? 'not-allowed' : 'pointer',
    flexShrink: 0, whiteSpace: 'nowrap',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {confirmDialog}
      {freeWindowDialog}
      <HubSectionLabel
        label="Lifecycle operations"
        sub="Season-stage controls"
        tone="var(--purple)"
        helpBtn={onHelp && (
          <button onClick={onHelp} style={helpBtnStyle} title="How do these controls work?">?</button>
        )}
      />
      <div style={{ padding: '18px 24px' }}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" style={{ gap: 14 }}>

          {/* Transfer Window */}
          <div data-tour="comm-transfer-window" style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Transfer window"
            status={twStatus}
            statusTone={twTone}
            sub="Controls when the transfer market is open. Toggle to open or close manually — combine with FREE TRANSFERS to also remove the per-round limit."
            when="Deadline-controlled leagues auto-open between gameweeks. Toggle to override (e.g. open earlier, or close during a postponement). Price lock and per-round limits still apply unless you also enable FREE TRANSFERS."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {isDeadlineControlled ? (
                  <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>Auto-managed · </span>
                    Opens and closes automatically based on matchday deadlines. Toggle to temporarily override.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>OPENS</span>
                        <input type="datetime-local" value={windowOpensAt} onChange={e => setWindowOpensAt(e.target.value)} className="ffl-input" />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>CLOSES</span>
                        <input type="datetime-local" value={windowClosesAt} onChange={e => setWindowClosesAt(e.target.value)} className="ffl-input" />
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>LIMIT · BLANK = UNLIMITED</span>
                      <input type="number" min="1" value={windowTransfers} onChange={e => setWindowTransfers(e.target.value)} placeholder="e.g. 5" className="ffl-input" />
                    </div>
                  </>
                )}
                <ToggleSwitch
                  checked={!!league?.transfers_open}
                  onChange={league?.transfers_open ? handleCloseNow : openTransferWindow}
                  disabled={commLoading}
                  labelOn="Window open"
                  labelOff="Window closed"
                />
              </div>
            }
          />
          </div>

          {/* Free transfers — Classic leagues only (draft leagues already have unlimited).
              Lifts the per-round transfer cap while the window is open. Does NOT override
              the open/closed window state — acts on top of normal window timing. */}
          {league?.format !== 'noduplicate' && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Free transfers"
            status={freeTransfers ? 'ON' : 'OFF'}
            statusTone={freeTransfers ? 'var(--positive)' : 'var(--mute)'}
            sub="Removes the per-round transfer limit (normally 3 free + penalty buys) while the transfer window is open. Budget, position, club cap, and window timing still apply."
            when="Enable mid-window when you want managers to make unlimited transfers — e.g. post-draft squad building or a generous transfer period. Disable to restore normal per-round limits."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {freeTransfers && (
                  <div style={{ padding: '8px 10px', background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>ON · </span>
                    Transfer limit lifted — managers can buy freely while the window is open.
                  </div>
                )}
                <ToggleSwitch
                  checked={freeTransfers}
                  onChange={() => toggleFreeTransfers(!freeTransfers)}
                  disabled={commLoading}
                  labelOn="Free transfers on"
                  labelOff="Free transfers off"
                />
              </div>
            }
          />
          </div>
          )}

          {/* Chips — per-league switches for Triple Captain / Joker / Max Cap. */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Chips"
            status={chipsDisabled.length === 0 ? 'ALL ON' : `${CHIPS.length - chipsDisabled.length}/${CHIPS.length} ON`}
            statusTone={chipsDisabled.length === 0 ? 'var(--positive)' : 'var(--warn)'}
            sub="Choose which chips managers in this league can play. Turning a chip off hides it from the Squad screen; chips already played keep their effect."
            when="Set before the first round. Each chip is once per tournament per manager."
            primary={<ChipsSwitches chipsDisabled={chipsDisabled} toggleChip={toggleChip} disabled={commLoading} />}
          />
          </div>

          {/* Emergency mid-matchday transfer toggle — relevant to any deadline-controlled
              league (matchday-deadline lock applies regardless of league_mode). */}
          {isDeadlineControlled && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Emergency transfers"
            status={activeFreeWindow ? 'ON' : 'OFF'}
            statusTone={activeFreeWindow ? 'var(--positive)' : 'var(--mute)'}
            sub="Forces the market open during a live matchday AND lifts the live-fixture price lock and the per-round transfer limit. Budget, position, club cap, and ownership rules still apply."
            when="Genuine emergencies only — e.g. reversing a manager's mistaken transfer or unblocking someone hit by a bug. For routine schedule fixes, use TRANSFER WINDOW OVERRIDE instead."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Caution · </span>
                  Managers can sub in players who already scored this round, or sub out players who already conceded points. Past points are NOT recalculated. Turn off as soon as the issue is resolved.
                </div>
                {activeFreeWindow && (
                  <div style={{ padding: '8px 10px', background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>ON · </span>
                    Auto-closes {new Date(activeFreeWindow.closes_at).toLocaleString()}
                  </div>
                )}
                <ToggleSwitch
                  checked={!!activeFreeWindow}
                  onChange={activeFreeWindow ? closeFreeWindow : openFreeWindow}
                  disabled={commLoading}
                  labelOn="Emergency transfers on"
                  labelOff="Emergency transfers off"
                />
              </div>
            }
          />
          </div>
          )}

          {/* Draft — draft mode only */}
          {(!league || league.format === 'noduplicate') && (
          <div data-tour="comm-draft-deadline">
          <LifecycleOp
            title="DRAFT"
            status={draftStatus}
            statusTone={draftTone}
            sub="Set the pick deadline, then run the allocation engine. Allocation runs once per season."
            when="After all managers submit picks. Before GW1 kickoff."
            primary={
              allocationDone ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                    ✓ Allocation complete — squads are live. The lottery cannot be re-run.
                  </div>
                  {/* Submission tracker still visible after allocation for reference */}
                  {draftMembers.length > 0 && draftSubmissions !== null && (
                    <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {/* Submission tracker — shows who has/hasn't submitted their pick list */}
                  {draftMembers.length > 0 && draftSubmissions !== null && (
                    <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                  )}
                  <div style={{ height: 1, background: 'var(--rule)', margin: '2px 0' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>DEADLINE (INFORMATIONAL)</span>
                    <input type="datetime-local" value={draftDeadline} onChange={e => setDraftDeadline(e.target.value)} className="ffl-input" />
                  </div>
                  <button onClick={setLeagueDraftDeadline} disabled={commLoading} style={{ ...btnBase, width: '100%', background: 'transparent', border: '1px solid var(--rule)', color: 'var(--paper)', fontSize: 'var(--fs-label)' }}>Set deadline</button>
                  <div style={{ height: 1, background: 'var(--rule)', margin: '4px 0' }} />
                  <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
                    Once done · 15 players / mgr · €100M budget · gk≤2 def≤5 mid≤5 fwd≤3
                  </div>
                  <button
                    onClick={handleRunAllocation}
                    disabled={commLoading}
                    style={opBtnStyle('var(--gold)')}
                  >RUN ALLOCATION ↯</button>
                </div>
              )
            }
          />
          </div>
          )}

          {/* Wishlist Draft — draft leagues only. Recurring per-round draft (migration
              294): mode for this round, league default, run now, submissions. */}
          {isWishlistDraftLeague(league) && (
          <div data-tour="comm-wishlist-draft">
          <LifecycleOp
            title="Wishlist draft"
            status={wlCard.label}
            statusTone={wlCard.tone}
            sub="Between rounds, managers rank the players they want and the draft hands them out fairly before the market opens. Manual: you run it (safety net 8h before kickoff). Auto: runs at the time you set. Disabled: free market."
            when="Set the mode once the previous round ends. Auto needs at least 6h notice; unless disabled, the draft always runs by kickoff − 8h."
            primary={
              <WishlistDraftControls
                leagueId={leagueId}
                status={wishlistStatus}
                members={wishlistMembers}
                submitted={wishlistSubmitted}
                reload={reloadWishlist}
                nextDraft={wishlistNextDraft}
                commissioner={commissioner}
              />
            }
          />
          </div>
          )}

          {/* Relaxation formula — draft leagues only. Admin-managed pause on the
              pool-pressure no-repeat relaxation (negative pilot feedback). Default
              OFF; locked ON once shared ownership already exists (tier > 0). */}
          {(!league || league.format === 'noduplicate') && (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
          <LifecycleOp
            title="Relaxation formula"
            status={relaxationEnabled ? 'ON' : 'OFF'}
            statusTone={relaxationEnabled ? 'var(--positive)' : 'var(--mute)'}
            sub="Lets the no-repeat rule relax (allow shared ownership) as the player pool tightens late in a cup. Off by default — no shared ownership regardless of pool pressure."
            when="Leave off unless managers are getting stuck with an empty pool late in a cup run. Once it kicks in and a player is already shared, it can't be turned back off for this league."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {relaxationLocked && (
                  <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Locked · </span>
                    Shared ownership already exists (tier {relaxationTier}) — this can't be disabled for this league.
                  </div>
                )}
                <ToggleSwitch
                  checked={relaxationEnabled}
                  onChange={() => toggleRelaxation(!relaxationEnabled)}
                  disabled={commLoading || (relaxationEnabled && relaxationLocked)}
                  labelOn="Relaxation on"
                  labelOff="Relaxation off"
                />
              </div>
            }
          />
          </div>
          )}

          {/* Score Recalculation */}
          <div data-tour="comm-score-recalc" style={{ display: 'flex' }}>
          <LifecycleOp
            title="Score recalculation"
            status="Utility · on-demand"
            statusTone="var(--mute)"
            sub="Scores run automatically — no action needed under normal conditions."
            when="Use only if a match score looks wrong or a fixture failed to score."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>Auto · </span>
                  Scores recalculate automatically after every match via scheduled jobs (post-match ~22:30 UTC, late finishers ~23:30 UTC, live every 2 min). You do not need to trigger anything.
                  <br /><br />
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>When to use · </span>
                  Only if a specific match shows incorrect points (e.g. a data correction from the provider arrived after scoring ran). Enter the fixture ID and recalculate — safe to re-run, overwrites with latest data.
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
                  <input type="text" value={scoreFixtureId} onChange={e => setScoreFixtureId(e.target.value)} placeholder="Fixture ID — e.g. f-1219435455" className="ffl-input" style={{ flex: 1 }} />
                  <button onClick={triggerScores} disabled={commLoading || !scoreFixtureId} style={compactBtn('var(--warn)', commLoading || !scoreFixtureId)}>RECALC ↯</button>
                </div>
              </div>
            }
          />
          </div>

          {/* Archive / reactivate — season-lifecycle control, available regardless of format/mode */}
          <div data-tour="comm-archive" style={{ display: 'flex' }}>
          <LifecycleOp
            title="Archive league"
            status={league?.archived ? 'ARCHIVED' : 'ACTIVE'}
            statusTone={league?.archived ? 'var(--mute)' : 'var(--positive)'}
            sub="Pauses scoring, matchday sync, and draft jobs for a league that's finished or dormant. Nothing is deleted."
            when="End of season, or a league that never got off the ground. Reactivate any time — jobs resume from the current round (no catch-up scoring for rounds missed while archived)."
            primary={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {league?.archived ? (
                  <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Archived · </span>
                    {league?.archived_at ? `Since ${new Date(league.archived_at).toLocaleDateString()}. ` : ''}Background jobs are skipped for this league.
                  </div>
                ) : (
                  <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                    <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Note · </span>
                    Managers can still view the league while archived — they just won't see new scores or matchdays until you reactivate.
                  </div>
                )}
                <ToggleSwitch
                  checked={!!league?.archived}
                  onChange={handleArchiveToggle}
                  disabled={commLoading}
                  labelOn="ARCHIVED"
                  labelOff="ACTIVE"
                />
              </div>
            }
          />
          </div>

          {/* H2H Calendar — only for Draft + H2H leagues */}
          {league?.h2h_enabled && (
            <div style={{ display: 'flex' }}>
              <H2HCalendarSection leagueId={leagueId} tournamentId={tournamentId} />
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
