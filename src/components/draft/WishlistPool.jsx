import { useState } from 'react';
import { IconWarning } from '../UiIcons';
import ClubCrest from '../ClubCrest';
import PositionChip from '../PositionChip';
import StatusDot from '../StatusDot';
import FormStrip from '../FormStrip';
import PlayerStatsPanel from '../PlayerStatsPanel';
import PlayerStatsDashboard from '../player/PlayerStatsDashboard';
import { useLeagueConfig } from '../../hooks/useLeagueConfig';
import { useLeagueOwnership } from '../../hooks/useLeagueOwnership';
import { usePlayerScoreDetail } from '../../hooks/usePlayerScoreDetail';
import { usePlayerStats } from '../../hooks/usePlayerStats';

function PoolRow({ player, owners, form, open, toggle, add }) {
  const { intel } = player;
  const onKey = e => { if (toggle && e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } };
  return (
    <div role="button" tabIndex={0} aria-expanded={open} onKeyDown={onKey} onClick={toggle}
      className={`flex items-center px-3 py-2.5 gap-2.5 transition-all duration-150 ${toggle ? 'cursor-pointer active:opacity-70' : 'opacity-40'}`}
      style={{ borderBottom: open ? 'none' : '1px solid var(--rule)' }}
    >
      <PositionChip pos={player.position} mobile />
      <ClubCrest name={player.club} size={22} />
      <div className="flex-1 min-w-0 flex items-center gap-2">
        {intel && <StatusDot status={intel.status ?? 'fit'} />}
        <div className="min-w-0 flex-1">
          <div className="flex items-center flex-wrap gap-1.5">
            <span className="text-[12px] font-bold truncate" style={{ color: open ? 'var(--accent)' : 'var(--paper)' }}>{player.name}</span>
            {intel?.status && intel.status !== 'fit' && (
              <span title={intel.reason ?? intel.status} style={{ fontSize: 11, flexShrink: 0 }}><IconWarning size={12} /></span>
            )}
            {toggle && <span className="text-[var(--mute)] text-[length:var(--fs-micro)] shrink-0">{open ? '▲' : '▼'}</span>}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--mute)] text-[length:var(--fs-micro)] truncate">{player.club}</span>
            {owners && <span className="text-[length:var(--fs-micro)] font-black shrink-0" style={{ color: 'var(--accent)' }}>Owned by {owners.join(', ')}</span>}
            <FormStrip rounds={form} />
          </div>
        </div>
      </div>
      <span className="text-[var(--mute)] text-[length:var(--fs-micro)] font-bold shrink-0">€{player.price}M</span>
      {add && (
        <button
          onClick={e => { e.stopPropagation(); add(); }}
          title="Add to wishlist"
          aria-label={`Add ${player.name} to wishlist`}
          className="hit-44 shrink-0 flex items-center justify-center rounded-full font-black active:scale-90 transition-transform"
          style={{ width: 22, height: 22, fontSize: 14, lineHeight: 1, backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
        >
          +
        </button>
      )}
    </div>
  );
}

/** Players I can still want, with their form and numbers. Without `onAdd` my list is full. */
export default function WishlistPool({ leagueId, players, owners, onAdd, nextPlace }) {
  const [dashboard, setDashboard] = useState(null);
  const { tournamentId } = useLeagueConfig(leagueId);
  const { ownershipMap } = useLeagueOwnership(leagueId);
  const { statsMap } = usePlayerStats(tournamentId);
  const { expandedPlayerId, playerDetails, togglePanel } = usePlayerScoreDetail();

  return (
    <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1.5">
      {players.length === 0 && (
        <div className="text-center py-8 text-[var(--mute)] text-[length:var(--fs-micro)] font-bold">No players found</div>
      )}
      {players.map(p => {
        const open = !!onAdd && expandedPlayerId === p.id;
        return (
          <div key={p.id}>
            <PoolRow player={p} owners={owners[p.id]} form={(statsMap[p.id] || []).slice(0, 5)} open={open}
              toggle={onAdd && (() => togglePanel(p.id))} add={onAdd && (() => { if (open) togglePanel(p.id); onAdd(p); })} />
            {open && (
              <>
                <PlayerStatsPanel detail={playerDetails[p.id]} position={p.position} isOwned={false} canBuy={false} saving={false} isLocked
                  onAction={() => {}} onViewStats={() => setDashboard(p)} />
                <div className="border border-[var(--rule)] border-t-0 px-3 py-2.5" style={{ background: 'var(--elev)' }}>
                  <div className="text-[length:var(--fs-micro)] text-[var(--mute)]">#{nextPlace} priority if added</div>
                </div>
              </>
            )}
          </div>
        );
      })}
      {dashboard && <PlayerStatsDashboard player={dashboard} ownershipPct={ownershipMap[dashboard.id]} onClose={() => setDashboard(null)} />}
    </div>
  );
}
