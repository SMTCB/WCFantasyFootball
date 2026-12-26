// The pitch and the bench of My team on a phone. The chips row is handed in as `children`.
import { Icon, IconWarning } from '../UiIcons';
import ClubCrest from '../ClubCrest';
import MobilePitchField from '../MobilePitchField';
import { POS_TONE } from '../../lib/formations';
import { fitnessTone } from '../../lib/intelligence';

// `team` is the squad with the incoming players in place, marked by `marks`.
export default function PhonePitch({ team, marks, captainName, round, roundLabel, selectedId, swapMode, onTap, onRules, children }) {
  const def = team.players.filter(p => p.position === 'DEF').length;
  const mid = team.players.filter(p => p.position === 'MID').length;
  const fwd = team.players.filter(p => p.position === 'FWD').length;
  const formation = [def, mid, fwd].filter(n => n > 0).join('-') || '—';
  return (
    <div style={{ paddingBottom: swapMode ? '120px' : '96px' }}>
      {/* Section header */}
      <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--rule)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
          <div>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginBottom: 4 }}>Starting XI</div>
            <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-title)', color: 'var(--paper)', lineHeight: 1, letterSpacing: '-0.01em' }}>{formation || 'No squad'}</div>
          </div>
          <button
            onClick={() => onRules()}
            title="Scoring & game rules"
            style={{ marginTop: 2, background: 'none', border: '1px solid var(--rule)', color: 'var(--mute)', fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-micro)', width: 18, height: 18, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >?</button>
        </div>
        <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', marginTop: 6 }}>
          {captainName ? `${team.isTripleCaptain ? 'TRIPLE CAPTAIN' : 'CAPTAIN'} ${captainName.split(' ').slice(-1)[0].toUpperCase()}` : 'No captain'}
          {round ? ` · GW${round.split('-r')[1] ?? round} PTS` : ''}
        </div>
      </div>

      <div data-tour="my-team-pitch" style={{ padding: '12px 16px 4px' }}>
        <MobilePitchField
          squad={team}
          onPlayerClick={onTap}
          pendingMarks={marks}
          selectedPlayerId={selectedId}
          matchdayLabel={roundLabel}
          ClubCrest={ClubCrest}
        />
      </div>

      {/* Bench strip — always visible so sub-in/out can be completed */}
      {team.bench.length > 0 && (
        <>
          {/* Bench divider */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px 6px', borderTop: '1px solid var(--rule)', marginTop: 4 }}>
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)' }}>Substitutes</div>
            <div style={{ flex: 1, height: 1, background: 'var(--rule)' }} />
            <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{team.bench.length}</div>
          </div>
          {team.bench.map((player, bi) => {
            const surname = player.name?.split(' ').slice(-1)[0]?.toUpperCase() ?? '?';
            const posColor = POS_TONE[player.position] ?? 'var(--pos-fwd)';
            const isSelected   = selectedId === player.id;
            const isSwapTarget = swapMode && !isSelected;
            const isLocked     = player.isLineupLocked;
            return (
              <button
                key={player.id}
                onClick={() => onTap(player)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                  padding: '9px 16px',
                  background: isSelected ? 'var(--accent-soft)' : isSwapTarget && !isLocked ? 'rgba(26,111,168,0.04)' : 'transparent',
                  borderBottom: '1px solid var(--rule)',
                  borderLeft: isSelected ? '2px solid var(--accent)' : isSwapTarget && !isLocked ? '2px solid rgba(0,180,216,0.3)' : '2px solid transparent',
                  opacity: isLocked ? 0.4 : isSwapTarget ? 1 : 0.7,
                  cursor: isLocked ? 'not-allowed' : 'pointer', textAlign: 'left',
                }}
              >
                <div style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', width: 28, flexShrink: 0, textAlign: 'right' }}>{isLocked ? <Icon name="lock" /> : `S${bi + 1}`}</div>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: fitnessTone(player), flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body)', color: 'var(--paper)', letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{surname}</span>
                    {player.intel?.status !== 'fit' && (
                      <span title={`${player.intel?.reason ?? player.intel?.status} — tap ? for status info`} style={{ fontSize: 'var(--fs-micro)', flexShrink: 0, cursor: 'help' }}><IconWarning size={12} /></span>
                    )}
                    <span style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: posColor, border: `1px solid ${posColor}50`, padding: '1px 4px', flexShrink: 0 }}>{player.position}</span>
                    {isSwapTarget && !isLocked && (
                      <span style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--accent)', border: '1px solid rgba(26,111,168,0.4)', padding: '1px 4px', flexShrink: 0 }}>SWAP</span>
                    )}
                    {isLocked && (
                      <span style={{ fontSize: 'var(--fs-label)', color: 'var(--mute)', border: '1px solid var(--rule)', padding: '1px 4px', flexShrink: 0 }}>LOCKED</span>
                    )}
                  </div>
                  {player.fixtureStatus && (
                    <div style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: player.fixtureStatus.color, marginTop: 1 }}>{player.fixtureStatus.label}</div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, minWidth: 40, justifyContent: 'flex-end' }}>
                  <ClubCrest name={player.club} size={16} />
                  <span style={{ fontFamily: 'Archivo, sans-serif', fontSize: 'var(--fs-micro)', color: 'var(--mute)' }}>{(player.club ?? '').substring(0, 3).toUpperCase()}</span>
                </div>
                <div style={{ fontFamily: 'Archivo Black, sans-serif', fontSize: 'var(--fs-body-lg)', color: 'var(--paper)', letterSpacing: '-0.02em', flexShrink: 0, minWidth: 24, textAlign: 'right' }}>{Math.round(player.points ?? 0)}</div>
              </button>
            );
          })}
        </>
      )}

      {children}
    </div>
  );
}
