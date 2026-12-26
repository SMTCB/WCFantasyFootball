// The League admin tab: its two layouts (computer and phone). Every part is a file in ./admin/.
// LeagueScreen imports HubShared itself, so nothing here may: see the import rule in CLAUDE.md.
import { useState, useEffect } from 'react';
import BetCreatorPanel from './BetCreatorPanel';
import useConfirmDialog from '../../hooks/useConfirmDialog';
import { CHIPS } from '../../lib/chips';
import { MONO, BODY, btnBase } from './admin/look';
import { HubSectionLabel, ToggleSwitch, MobLifecycleCard, MobSectionHeader, CommMsg, ChipsSwitches } from './admin/parts';
import { HelpOverlay } from './admin/HelpOverlay';
import { SeasonStepper, MobSeasonStepper } from './admin/SeasonStepper';
import { DraftSubmissionTracker } from './admin/DraftSubmissions';
import { ResolvePendingBets } from './admin/PendingBets';
import { BettingHistory } from './admin/BettingHistory';
import { useFreeTransferWindow, useFreeTransfersConfig, useChipsConfig, useRelaxationFormulaConfig } from './admin/useLeagueSettings';
import { P2PChallengesConfig } from './admin/BetSettings';
import { WishlistDraftControls } from './admin/WishlistDraft';
import { LifecycleOps } from './admin/SeasonControls';
import { H2HCalendarSection } from './admin/DuelCalendar';
import { NewsPostForm } from './admin/NewsPostForm';
import { useDraftSubmissionTracker, isWishlistDraftLeague, useWishlistDraftAdmin, wishlistCardStatus } from './admin/useDrafts';

// Root export
export default function CommissionerPanel({ commissioner, leagueId, tournamentId, windowType = null, memberCount = 0, leagueName = 'LEAGUE', league = null }) {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);
  const [helpModal, setHelpModal] = useState(null); // null | 'commissioner' | 'lifecycle'

  // Emergency transfers — shared state/handlers across desktop LifecycleOps grid
  // and the mobile lifecycle cards below. Called unconditionally (Rules of Hooks)
  // even though it's only rendered on one of the two layouts per render.
  const { activeFreeWindow, openFreeWindow, closeFreeWindow, freeWindowDialog } = useFreeTransferWindow(leagueId, commissioner);
  const [askConfirm, confirmDialog] = useConfirmDialog();
  // Free transfers config — same dual-call pattern as useFreeTransferWindow above.
  const { freeTransfers: mobFreeTransfers, toggleFreeTransfers: mobToggleFreeTransfers } = useFreeTransfersConfig(leagueId, commissioner);
  const { chipsDisabled: mobChipsDisabled, toggleChip: mobToggleChip } = useChipsConfig(leagueId, commissioner);
  const { relaxationEnabled: mobRelaxationEnabled, relaxationLocked: mobRelaxationLocked, relaxationTier: mobRelaxationTier, toggleRelaxation: mobToggleRelaxation } = useRelaxationFormulaConfig(leagueId, commissioner);
  // Draft submission tracker — same dual-call pattern, shared by desktop LifecycleOps and the mobile DRAFT card.
  const { draftMembers, draftSubmissions } = useDraftSubmissionTracker(leagueId, league);
  // Wishlist draft — mobile card only (desktop LifecycleOps loads its own copy).
  const { wishlistStatus: mobWlStatus, wishlistMembers: mobWlMembers, wishlistSubmitted: mobWlSubmitted, wishlistNextDraft: mobWlNext, reloadWishlist: mobReloadWishlist } = useWishlistDraftAdmin(isMobile ? leagueId : null, league);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const {
    commLoading, commMsg, setCommMsg,
    openBets, resolutionBetsLoading,
    allBets, allBetsLoading, fetchAllBets,
    setSelectedBetForResolution,
    betResolutionAnswers, setBetResolutionAnswers, toggleBetResolutionAnswer,
    betSubmissions, answerGrouped, betPickCount,
    fetchOpenBets, fetchBetSubmissions, resolveBet, resolveNoWinner, voidBet,
  } = commissioner;

  if (isMobile) {
    // ── Mobile layout ────────────────────────────────────────────────────────
    const {
      windowOpensAt, setWindowOpensAt,
      windowClosesAt, setWindowClosesAt,
      windowTransfers, setWindowTransfers,
      openTransferWindow, closeTransferWindow,
      draftDeadline, setDraftDeadline, setLeagueDraftDeadline,
      triggerDraftAllocation,
      scoreFixtureId, setScoreFixtureId, triggerScores,
      archiveLeague, unarchiveLeague,
    } = commissioner;

    const mobBtn = { ...btnBase, width: '100%', fontSize: 'var(--fs-label)' };

    // Allocation state (mobile)
    const mobNow = new Date();
    const mobDeadlinePassed = league?.draft_deadline && new Date(league.draft_deadline) <= mobNow;
    const mobAllocationDone = league?.cup_phase && league.cup_phase !== 'pre_cup';

    // AUDIT-58-A3: derive live status labels for mobile cards (mirrors desktop LifecycleOps).
    // See the desktop `isDeadlineControlled` definition above for why this must NOT be
    // derived from `windowType` — it reflects the currently-active window's type, not
    // whether this league uses the matchday-deadline lock system at all.
    const mobIsDeadlineControlled = !!tournamentId;
    const mobTwStatus = mobIsDeadlineControlled
                      ? (league?.transfers_open ? 'Open (override)' : 'Auto-managed')
                      : league?.transfers_open ? 'OPEN' : 'CLOSED';
    const mobTwTone   = mobIsDeadlineControlled
                      ? (league?.transfers_open ? 'var(--positive)' : 'var(--warn)')
                      : league?.transfers_open ? 'var(--positive)' : 'var(--danger)';

    const mobDraftStatus = !league?.draft_deadline ? 'Not set'
                         : mobAllocationDone       ? 'ALLOCATED'
                         : mobDeadlinePassed        ? 'Deadline passed'
                         :                           'Deadline set';
    const mobDraftTone   = !league?.draft_deadline ? 'var(--mute)'
                         : mobAllocationDone       ? 'var(--positive)'
                         : mobDeadlinePassed        ? 'var(--warn)'
                         :                           'var(--positive)';

    // Emergency transfers status labels (state/handlers from the top-level hook above).
    const mobEtStatus = activeFreeWindow ? 'ON' : 'OFF';
    const mobEtTone   = activeFreeWindow ? 'var(--positive)' : 'var(--mute)';

    const mobHandleArchiveToggle = () => {
      if (league?.archived) { unarchiveLeague(); return; }
      askConfirm({
        title: 'Archive this league?',
        body: 'Scoring, matchday sync, and draft jobs will stop running for it until you reactivate. Nothing is deleted.',
        confirmLabel: 'Archive',
        onConfirm: archiveLeague,
      });
    };

    return (
      <div style={{ flex: 1, overflow: 'auto', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
        {confirmDialog}
        {freeWindowDialog}
        <HelpOverlay topic={helpModal} onClose={() => setHelpModal(null)} />
        <CommMsg msg={commMsg} onDismiss={() => setCommMsg(null)} />
        <MobSeasonStepper league={league} memberCount={memberCount} windowType={windowType} onHelp={() => setHelpModal('commissioner')} />

        {/* Lifecycle ops (mobile) — moved above bets; cards have margin: 0 14px built in */}
        <MobSectionHeader label="Lifecycle operations" sub="Season controls" tone="var(--purple)" onHelp={() => setHelpModal('lifecycle')} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 80 }}>
          <div data-tour="comm-transfer-window">
          <MobLifecycleCard title="Transfer window" status={mobTwStatus} tone={mobTwTone} when="Deadline-controlled leagues auto-open between gameweeks. Toggle to override. Combine with FREE TRANSFERS to also remove the per-round limit.">
            {tournamentId ? (
              <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--warn)' }}>Auto-managed · </span>
                Opens and closes automatically based on matchday deadlines. Toggle to temporarily override.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>OPENS</span>
                  <input type="datetime-local" value={windowOpensAt} onChange={e => setWindowOpensAt(e.target.value)} className="ffl-input" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>CLOSES</span>
                  <input type="datetime-local" value={windowClosesAt} onChange={e => setWindowClosesAt(e.target.value)} className="ffl-input" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>LIMIT · BLANK = UNLIMITED</span>
                  <input type="number" min="1" value={windowTransfers} onChange={e => setWindowTransfers(e.target.value)} placeholder="e.g. 5" className="ffl-input" />
                </div>
              </>
            )}
            <ToggleSwitch
              checked={!!league?.transfers_open}
              onChange={league?.transfers_open
                ? () => askConfirm({
                  title: 'Close the transfer window?',
                  body: 'Managers will not be able to make transfers until it is reopened.',
                  confirmLabel: 'Close window',
                  onConfirm: closeTransferWindow,
                })
                : openTransferWindow}
              disabled={commLoading}
              labelOn="Window open"
              labelOff="Window closed"
            />
          </MobLifecycleCard>
          </div>

          {/* Free transfers (mobile) — Classic leagues only */}
          {league?.format !== 'noduplicate' && (
          <MobLifecycleCard title="Free transfers" status={mobFreeTransfers ? 'ON' : 'OFF'} tone={mobFreeTransfers ? 'var(--positive)' : 'var(--mute)'} when="Enable when you want unlimited transfers — e.g. post-draft building. Disable to restore per-round limits.">
            {mobFreeTransfers && (
              <div style={{ padding: '8px 10px', background: 'rgba(24,201,107,0.06)', border: '1px solid rgba(24,201,107,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>ON · </span>
                Transfer limit lifted — managers can buy freely while the window is open.
              </div>
            )}
            <ToggleSwitch
              checked={mobFreeTransfers}
              onChange={() => mobToggleFreeTransfers(!mobFreeTransfers)}
              disabled={commLoading}
              labelOn="Free transfers on"
              labelOff="Free transfers off"
            />
          </MobLifecycleCard>
          )}

          <MobLifecycleCard title="Chips" status={mobChipsDisabled.length === 0 ? 'ALL ON' : `${CHIPS.length - mobChipsDisabled.length}/${CHIPS.length} ON`} tone={mobChipsDisabled.length === 0 ? 'var(--positive)' : 'var(--warn)'} when="Set before the first round. Turning a chip off hides it from managers; chips already played keep their effect.">
            <ChipsSwitches chipsDisabled={mobChipsDisabled} toggleChip={mobToggleChip} disabled={commLoading} />
          </MobLifecycleCard>

          {mobIsDeadlineControlled && (
          <div data-tour="comm-emergency-transfers">
          <MobLifecycleCard title="Emergency transfers" status={mobEtStatus} tone={mobEtTone} when="Genuine emergencies only — e.g. reversing a manager's mistaken transfer or unblocking someone hit by a bug. For routine schedule fixes, use TRANSFER WINDOW OVERRIDE instead.">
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
          </MobLifecycleCard>
          </div>
          )}

          {(!league || league.format === 'noduplicate') && (
          <div data-tour="comm-draft-deadline">
          <MobLifecycleCard title="DRAFT" status={mobDraftStatus} tone={mobDraftTone} when="After all picks. Before GW1.">
            {mobAllocationDone ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--positive)', lineHeight: 1.5 }}>
                  ✓ Allocation complete — squads are live
                </div>
                {draftMembers.length > 0 && draftSubmissions !== null && (
                  <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                )}
              </div>
            ) : (
              <>
                {draftMembers.length > 0 && draftSubmissions !== null && (
                  <DraftSubmissionTracker members={draftMembers} submitted={draftSubmissions} />
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>DEADLINE (INFORMATIONAL)</span>
                  <input type="datetime-local" value={draftDeadline} onChange={e => setDraftDeadline(e.target.value)} className="ffl-input" />
                </div>
                <button onClick={setLeagueDraftDeadline} disabled={commLoading} style={{ ...mobBtn, background: 'transparent', color: 'var(--paper)', border: '1px solid var(--rule)' }}>Set deadline</button>
                <div style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6 }}>15 PLAYERS / MGR · €100M · GK≤2 DEF≤5 MID≤5 FWD≤3</div>
                <button
                  onClick={() => askConfirm({
                    title: 'Run squad allocation?',
                    body: 'This allocates squads for all managers. It cannot be undone without a manual reset.',
                    confirmLabel: 'Run allocation',
                    slideToConfirm: true,
                    onConfirm: triggerDraftAllocation,
                  })}
                  disabled={commLoading}
                  style={{ ...mobBtn, background: 'var(--gold)', color: 'var(--bg)' }}
                >RUN ALLOCATION ↯</button>
              </>
            )}
          </MobLifecycleCard>
          </div>
          )}

          {isWishlistDraftLeague(league) && (
          <div data-tour="comm-wishlist-draft">
          <MobLifecycleCard
            title="Wishlist draft"
            status={wishlistCardStatus(mobWlStatus).label}
            tone={wishlistCardStatus(mobWlStatus).tone}
            when="Set the mode once the previous round ends. Auto needs at least 6h notice; unless disabled, the draft always runs by kickoff − 8h."
          >
            <WishlistDraftControls
              leagueId={leagueId}
              status={mobWlStatus}
              members={mobWlMembers}
              submitted={mobWlSubmitted}
              reload={mobReloadWishlist}
              nextDraft={mobWlNext}
              commissioner={commissioner}
            />
          </MobLifecycleCard>
          </div>
          )}

          {(!league || league.format === 'noduplicate') && (
          <div>
          <MobLifecycleCard title="Relaxation formula" status={mobRelaxationEnabled ? 'ON' : 'OFF'} tone={mobRelaxationEnabled ? 'var(--positive)' : 'var(--mute)'} when="Leave off unless managers get stuck with an empty pool late in a cup run. Locks ON once shared ownership exists.">
            {mobRelaxationLocked && (
              <div style={{ padding: '8px 10px', background: 'rgba(240,180,0,0.06)', border: '1px solid rgba(240,180,0,0.25)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--warn)', lineHeight: 1.5 }}>
                <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)' }}>Locked · </span>
                Shared ownership already exists (tier {mobRelaxationTier}) — can't disable.
              </div>
            )}
            <ToggleSwitch
              checked={mobRelaxationEnabled}
              onChange={() => mobToggleRelaxation(!mobRelaxationEnabled)}
              disabled={commLoading || (mobRelaxationEnabled && mobRelaxationLocked)}
              labelOn="Relaxation on"
              labelOff="Relaxation off"
            />
          </MobLifecycleCard>
          </div>
          )}

          <div data-tour="comm-score-recalc">
          <MobLifecycleCard title="Score recalculation" status="UTILITY" tone="var(--mute)" when="Only if a match shows incorrect points.">
            <div style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--rule)', fontFamily: BODY, fontSize: 'var(--fs-label)', color: 'var(--mute)', lineHeight: 1.6, marginBottom: 8 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--positive)' }}>Auto · </span>
              Scores run automatically after every match. No action needed under normal conditions.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontFamily: MONO, fontSize: 'var(--fs-label)', color: 'var(--paper)' }}>Fixture id</span>
              <input type="text" value={scoreFixtureId} onChange={e => setScoreFixtureId(e.target.value)} placeholder="e.g. f-1219435455" className="ffl-input" />
            </div>
            <button onClick={triggerScores} disabled={commLoading || !scoreFixtureId} style={{ ...mobBtn, background: commLoading || !scoreFixtureId ? 'var(--elev)' : 'var(--warn)', color: commLoading || !scoreFixtureId ? 'var(--mute)' : 'var(--bg)', cursor: commLoading || !scoreFixtureId ? 'not-allowed' : 'pointer' }}>RECALCULATE ↯</button>
          </MobLifecycleCard>
          </div>

          <div data-tour="comm-archive">
          <MobLifecycleCard title="Archive league" status={league?.archived ? 'ARCHIVED' : 'ACTIVE'} tone={league?.archived ? 'var(--mute)' : 'var(--positive)'} when="End of season, or a league that never got off the ground. Reactivate any time — jobs resume from the current round, no catch-up scoring for rounds missed while archived.">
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
              onChange={mobHandleArchiveToggle}
              disabled={commLoading}
              labelOn="ARCHIVED"
              labelOff="ACTIVE"
            />
          </MobLifecycleCard>
          </div>
        </div>

        {/* Bet management (mobile) */}
        <MobSectionHeader label="Bet management" sub="Create · resolve · history" tone="var(--accent)" />
        <div style={{ padding: '0 14px' }}>
          <BetCreatorPanel
            leagueId={leagueId}
            tournamentId={tournamentId}
            commLoading={commLoading}
            setCommMsg={setCommMsg}
            onCreated={() => { fetchOpenBets(); fetchAllBets(); }}
          />
        </div>
        <ResolvePendingBets
          openBets={openBets}
          resolutionBetsLoading={resolutionBetsLoading}
          setSelectedBetForResolution={setSelectedBetForResolution}
          betResolutionAnswers={betResolutionAnswers}
          toggleBetResolutionAnswer={toggleBetResolutionAnswer}
          setBetResolutionAnswers={setBetResolutionAnswers}
          betSubmissions={betSubmissions}
          answerGrouped={answerGrouped}
          betPickCount={betPickCount}
          fetchBetSubmissions={fetchBetSubmissions}
          resolveBet={resolveBet}
          resolveNoWinner={resolveNoWinner}
          voidBet={voidBet}
          commLoading={commLoading}
          commMsg={commMsg}
          memberCount={memberCount}
        />
        <BettingHistory
          allBets={allBets}
          allBetsLoading={allBetsLoading}
          fetchAllBets={fetchAllBets}
          memberCount={memberCount}
          isMobile
        />

          {/* P2P Challenges config (mobile) */}
          <P2PChallengesConfig leagueId={leagueId} isMobile commLoading={commLoading} setCommMsg={setCommMsg} />

        {/* H2H Calendar (mobile) — only for Draft + H2H leagues */}
        {league?.h2h_enabled && (
          <>
            <MobSectionHeader label="H2H calendar" sub="Schedule management" tone="var(--gold)" />
            <div style={{ padding: '0 14px' }}>
              <H2HCalendarSection leagueId={leagueId} tournamentId={tournamentId} isMobile />
            </div>
          </>
        )}

        {/* League news (mobile) */}
        <MobSectionHeader label="League news" sub="Post to activity feed" tone="var(--danger)" />
        <NewsPostForm leagueId={leagueId} setCommMsg={setCommMsg} isMobile />

      </div>
    );
  }

  // ── Desktop layout ──────────────────────────────────────────────────────────
  return (
    <div style={{ flex: 1, overflow: 'auto', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <HelpOverlay topic={helpModal} onClose={() => setHelpModal(null)} />
      <CommMsg msg={commMsg} onDismiss={() => setCommMsg(null)} />

      {/* Zone A — Season stepper */}
      <SeasonStepper
        leagueName={leagueName}
        memberCount={memberCount}
        league={league}
        windowType={windowType}
        onHelp={() => setHelpModal('commissioner')}
      />

      {/* Zone B — Lifecycle ops (moved above bets) */}
      <LifecycleOps
        commissioner={commissioner}
        leagueId={leagueId}
        tournamentId={tournamentId}
        league={league}
        onHelp={() => setHelpModal('lifecycle')}
        draftMembers={draftMembers}
        draftSubmissions={draftSubmissions}
      />

      {/* Zone C — Bet creation */}
      <HubSectionLabel label="Create bet" sub="Football prediction widget" tone="var(--accent)" />
      <div style={{ padding: '14px 22px' }}>
        <BetCreatorPanel
          leagueId={leagueId}
          tournamentId={tournamentId}
          commLoading={commLoading}
          setCommMsg={setCommMsg}
          onCreated={() => { fetchOpenBets(); fetchAllBets(); }}
        />
      </div>

      {/* Zone D — Bet resolution */}
      <ResolvePendingBets
        openBets={openBets}
        resolutionBetsLoading={resolutionBetsLoading}
        setSelectedBetForResolution={setSelectedBetForResolution}
        betResolutionAnswers={betResolutionAnswers}
        toggleBetResolutionAnswer={toggleBetResolutionAnswer}
        setBetResolutionAnswers={setBetResolutionAnswers}
        betSubmissions={betSubmissions}
        answerGrouped={answerGrouped}
        betPickCount={betPickCount}
        fetchBetSubmissions={fetchBetSubmissions}
        resolveBet={resolveBet}
        resolveNoWinner={resolveNoWinner}
        voidBet={voidBet}
        commLoading={commLoading}
        commMsg={commMsg}
        memberCount={memberCount}
      />

      {/* Zone E — Betting history */}
      <BettingHistory
        allBets={allBets}
        allBetsLoading={allBetsLoading}
        fetchAllBets={fetchAllBets}
        memberCount={memberCount}
      />

      {/* P2P Challenges config */}
      <HubSectionLabel label="Bets" sub="Coin entry fee & stake limits" tone="var(--gold)" />
      <P2PChallengesConfig leagueId={leagueId} commLoading={commLoading} setCommMsg={setCommMsg} />

      {/* League News — breaking news form */}
      <HubSectionLabel label="League news" sub="Post to activity feed" tone="var(--danger)" />
      <NewsPostForm leagueId={leagueId} setCommMsg={setCommMsg} />

    </div>
  );
}
