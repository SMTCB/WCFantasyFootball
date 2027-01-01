// New bet, from the Room: pick the kind, then the form for it.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../Button';
import { Icon } from '../UiIcons';
import { HEAD } from './look';
import { BetSheet } from './parts';
import { CreateGroupBetModal } from './CreateGroupBetModal';
import OneTapSheet from './OneTapSheet';
import { CreateChallengeModal } from './CreateChallengeModal';

// ── Unified "New Bet" entry point ──────────────────────────────────────────────
// Picks a bet kind (Football GW / Freeform), then delegates to the existing,
// battle-tested create modals rather than a new form — CreateChallengeModal for
// Football GW (only path with auto-resolve), CreateGroupBetModal for Freeform
// (any target shape, including a single person via the new "One Person" mode).
export function BetKindPicker({ onPick, onClose, hasCompetitions }) {
  return (
    <BetSheet onClose={onClose} maxWidth={520} padBottom={24}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 18 }}>
          <div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 5 }}>New Bet</div>
            <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)' }}>What kind of bet?</div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 'var(--tap)', height: 'var(--tap)', borderRadius: '50%', border: '1.5px solid var(--rule)', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-body-lg)', color: 'var(--text2)' }}
          >×</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {hasCompetitions && (
            <button
              onClick={() => onPick('football')}
              style={{ textAlign: 'left', padding: '14px 16px', borderRadius: 10, cursor: 'pointer', background: 'var(--elev)', border: '2px solid var(--rule)' }}
            >
              <div style={{ fontSize: 'var(--fs-body-lg)', fontWeight: 700, color: 'var(--text)', marginBottom: 3 }}>⚽ Football GW</div>
              <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Auto-resolved gameweek total — one person, head-to-head</div>
            </button>
          )}
          <button
            onClick={() => onPick('freeform')}
            style={{ textAlign: 'left', padding: '14px 16px', borderRadius: 10, cursor: 'pointer', background: 'var(--elev)', border: '2px solid var(--rule)' }}
          >
            <div style={{ fontSize: 'var(--fs-body-lg)', fontWeight: 700, color: 'var(--text)', marginBottom: 3 }}><Icon name="chat" /> Freeform</div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Bet on anything — one person, a few, or the whole Clubhouse</div>
          </button>
        </div>
    </BetSheet>
  );
}

// A bet always lives in a Clubhouse. With none yet, send the person to where they
// can create or join one instead of leaving them at a dead end.
export function NoClubhousePrompt({ onClose }) {
  const navigate = useNavigate();
  const go = () => { onClose(); navigate('/clubhouse'); };
  return (
    <BetSheet onClose={onClose} maxWidth={520} padBottom={24}>
        <div style={{ ...HEAD, fontSize: 'var(--fs-heading)', color: 'var(--text)', marginBottom: 8 }}>Bets live in a Clubhouse</div>
        <div style={{ fontSize: 'var(--fs-body)', color: 'var(--text2)', lineHeight: 1.5, marginBottom: 18 }}>
          Create a Clubhouse for your friends, or join one with an invite code. Then you can start a bet.
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Button
            onClick={go}>Create or join a Clubhouse</Button>
          <button
            onClick={onClose}
            style={{ minHeight: 'var(--tap)', padding: 12, borderRadius: 10, border: '1px solid var(--rule)', cursor: 'pointer', background: 'transparent', color: 'var(--mute)', fontSize: 'var(--fs-label)', ...HEAD }}
          >Not now</button>
        </div>
    </BetSheet>
  );
}

// Exported so the Room can open it in place (lazy-loaded there).
export function NewBetModal({
  onClose, onCreateChallenge, onCreateBet, onPutBet, onPutRound, wallet, circleId, circleName,
  currentUserId, members, footballLeagues, betsEnabled,
}) {
  const hasCompetitions = (footballLeagues ?? []).length > 0;
  const [betKind, setBetKind] = useState(() => (hasCompetitions ? null : 'freeform'));
  const backToPicker = hasCompetitions ? () => setBetKind(null) : undefined;

  if (!circleId) return <NoClubhousePrompt onClose={onClose} />;

  if (betKind === null) {
    return <BetKindPicker onPick={setBetKind} onClose={onClose} hasCompetitions={hasCompetitions} />;
  }

  if (betKind === 'football') {
    return (
      <CreateChallengeModal
        onClose={onClose} onCreate={onCreateChallenge} onBack={backToPicker}
        wallet={wallet} circleId={circleId} circleName={circleName}
        currentUserId={currentUserId} members={members} footballLeagues={footballLeagues}
        forcedBetType="gw_total"
      />
    );
  }

  // Freeform routes through Group Bets (p2p_bets) so a 1:1 freeform bet lands on the
  // same joinable/extensible schema as group bets — unless this Clubhouse has Group
  // Bets switched off, in which case create_p2p_bet has no server-side check for that
  // flag, so the fallback to the legacy 1:1-only challenge path has to happen here.
  if (!betsEnabled) {
    return (
      <CreateChallengeModal
        onClose={onClose} onCreate={onCreateChallenge} onBack={backToPicker}
        wallet={wallet} circleId={circleId} circleName={circleName}
        currentUserId={currentUserId} members={members} footballLeagues={footballLeagues}
        forcedBetType="freeform"
      />
    );
  }

  if (onPutBet) {
    return <OneTapSheet onClose={onClose} onPut={onPutBet} onPutRound={onPutRound} circleId={circleId} people={members ?? []} userId={currentUserId} balance={wallet?.balance} />;
  }

  return (
    <CreateGroupBetModal
      onClose={onClose} onCreate={onCreateBet} onBack={backToPicker}
      wallet={wallet} circleId={circleId} circleName={circleName} members={members}
      currentUserId={currentUserId}
    />
  );
}
