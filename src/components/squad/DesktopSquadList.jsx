// Every player I have, by position, in the List view on a computer.
import { POS_ORDER, POS_LABEL, POS_BADGE_COLOR } from '../../lib/formations';
import SectionHeader from '../SectionHeader';
import PlayerCard from '../PlayerCard';
import { AvailabilityBadge } from '../AvailabilityBadge';

// `auctionButton` draws the auction button of a player; false outside draft leagues.
export default function DesktopSquadList({ squad, limits, squadSize, selectedId, swapMode, onTap, onStats, onSign, flagMap, onFlag, auctionButton }) {
  const { players, bench, captainId } = squad;
  const benchIds = new Set(bench.map(b => b.id));
  const squadFull = players.length + bench.length >= squadSize;
  return (
    <div>
      {POS_ORDER.map(pos => {
        const posStarters = players.filter(p => p.position === pos);
        const posBench    = bench.filter(p => p.position === pos);
        const allPos      = [...posStarters, ...posBench];
        const limit       = limits[pos] ?? 0;
        const emptySlots  = squadFull ? 0 : Math.max(0, limit - allPos.length);
        const posColor    = POS_BADGE_COLOR[pos] ?? 'var(--mute)';
        if (!allPos.length && !emptySlots) return null;
        return (
          <div key={pos}>
            <SectionHeader title={POS_LABEL[pos]} />
            {allPos.map(player => {
              const isBench = benchIds.has(player.id);
              const rowAction = (
                <div role="presentation" className="flex flex-col items-end gap-1" onClick={e => e.stopPropagation()}>
                  <button className="hit-44"
                    onClick={() => onStats(player)}
                    style={{
                      fontFamily: 'Archivo, sans-serif',
                      fontSize: 'var(--fs-micro)', fontWeight: 800,
                      padding: '2px 6px',
                      border: '1px solid var(--accent)',
                      color: 'var(--accent)',
                      background: 'var(--accent-soft)',
                      flexShrink: 0,
                      cursor: 'pointer',
                    }}
                  >
                    Stats ↗
                  </button>
                  <span
                    style={{
                      fontFamily: 'Archivo, sans-serif',
                      fontSize: 'var(--fs-micro)', fontWeight: 800,
                      padding: '2px 6px',
                      border: isBench ? '1px solid var(--rule)' : '1px solid rgba(26,111,168,0.4)',
                      color: isBench ? 'var(--mute)' : 'var(--accent)',
                      background: isBench ? 'transparent' : 'var(--accent-soft)',
                      flexShrink: 0,
                      pointerEvents: 'none',
                    }}
                  >
                    {isBench ? 'BENCH' : 'START'}
                  </span>
                  <AvailabilityBadge
                    playerId={player.id}
                    isFlagged={!!flagMap[player.id]}
                    isOwn={true}
                    onToggle={() => onFlag(player)}
                  />
                  {auctionButton && auctionButton(player, '2px 6px')}
                </div>
              );
              return (
                <div key={player.id}>
                  <PlayerCard
                    player={player}
                    variant="row"
                    isCaptain={player.id === captainId}
                    isTripleCaptain={squad.isTripleCaptain}
                    isJoker={false}
                    onClick={onTap}
                    isSelected={selectedId === player.id}
                    isSwapTarget={swapMode && selectedId !== player.id}
                    showIntelligence
                    showPrice
                    action={rowAction}
                  />
                </div>
              );
            })}
            {Array.from({ length: emptySlots }).map((_, i) => (
              <button
                key={`empty-${pos}-${i}`}
                onClick={() => onSign(pos)}
                className="w-full flex items-center gap-3 px-5 py-3 transition-all active:opacity-70"
                style={{
                  borderBottom:  '1px solid var(--rule)',
                  borderLeft:    `2px dashed ${posColor}40`,
                  background:    `${posColor}06`,
                  cursor:        'pointer',
                }}
              >
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0"
                  style={{ background: `${posColor}12`, border: `1.5px dashed ${posColor}50` }}
                >
                  +
                </div>
                <div className="flex-1 text-left">
                  <div className="text-[12px] font-bold" style={{ color: posColor, fontFamily: 'Archivo Black, sans-serif' }}>
                    ADD {pos}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--mute)' }}>
                    Tap to sign a player
                  </div>
                </div>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
