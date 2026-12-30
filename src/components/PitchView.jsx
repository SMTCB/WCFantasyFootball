import { useEffect, useRef, useState } from 'react';
import ClubCrest from './ClubCrest';
import { xPositions, buildPitchTokens, STATUS_COLOR } from '../lib/pitchLayout';

/**
 * PitchView — renders the squad on a pitch surface.
 *
 * Desktop (variant="desktop"): flex:1 container, fills available column height.
 *   Tokens are absolute-positioned at x%/y% within the inner pitch surface.
 *
 * Mobile (variant="mobile"): fixed aspect-ratio container (3/2).
 *   Same tokens, same layout.
 *
 * Pitch anatomy (spec-exact, z-order back→front):
 *   1. Pitch surface — dark gradient rect, border-radius 8, inset 1px border
 *   2. Four horizontal lane lines at y=22/46/70/92%, cyan-tint
 *   3. Centre circle (160px) + halfway line — nothing else
 *   4. Lane labels FWD/MID/DEF/GK — inside pitch at left:18, on top of lines
 *   5. Fixture context strip — top:14px, mono 10px
 *   6. Player HybridToken pills
 */

// ── HybridToken — the only token style (spec §Token spec) ─────────────────────
function HybridToken({ player, no, x, y, slot = 100, isCaptain, onClick, isSelected, compact, pending }) {
  const surname = player.name?.split(' ').slice(-1)[0]?.toUpperCase() ?? player.name?.toUpperCase() ?? '?';
  const club    = (player.club ?? '').substring(0, 3).toUpperCase();
  const pts     = Math.round(player.points ?? 0);
  const sc      = STATUS_COLOR[player.intel?.status] ?? 'var(--positive)';

  if (compact) {
    // Compact token: position-coloured pill, surname, pts — no number badge
    const posColor = player.position === 'GK' ? 'var(--pos-gk)'
      : player.position === 'DEF' ? 'var(--pos-def)'
      : player.position === 'MID' ? 'var(--pos-mid)'
      : 'var(--pos-fwd)';
    return (
      <div role="button" tabIndex={0} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); (() => onClick(player))(e); } }}
        data-testid={`token-${player.id}`} data-position={player.position}
        onClick={() => onClick(player)}
        style={{
          position:    'absolute',
          left:        `${x}%`,
          top:         `${y}%`,
          transform:   'translate(-50%, -50%)',
          // never wider than its slot in the row, so a 5-man line can't overlap
          maxWidth:    `calc(${slot}% - 6px)`,
          display:     'flex',
          flexDirection: 'column',
          alignItems:  'center',
          gap:         2,
          cursor:      'pointer',
          zIndex:      10,
          userSelect:  'none',
        }}
      >
        <div style={{
          padding:      '3px 7px',
          background:   'var(--card)',
          border:       `1px solid ${isSelected ? 'var(--accent)' : posColor}`,
          borderRadius: 3,
          fontFamily:   'Archivo Black, sans-serif',
          fontSize: 'var(--fs-micro)',
          letterSpacing: '-0.01em',
          textTransform: 'uppercase',
          color:        'var(--paper)',
          whiteSpace:   'nowrap',
          overflow:     'hidden',
          textOverflow: 'ellipsis',
          maxWidth:     '100%',
          boxSizing:    'border-box',
        }}>
          {surname}
        </div>
        <div style={{
          fontFamily:   'JetBrains Mono, monospace',
          fontSize: 'var(--fs-micro)',
          color:        pts > 0 ? 'var(--positive)' : 'var(--mute)',
          letterSpacing: '.1em',
        }}>
          {pts > 0 ? `+${pts}` : club}
        </div>
        {isCaptain && (
          <div style={{
            position:    'absolute',
            top: -6, right: -6,
            width: 14, height: 14,
            borderRadius: '50%',
            background:  'var(--gold)',
            color:       'var(--bg)',
            fontFamily:  'Archivo Black, sans-serif',
            fontSize: 'var(--fs-micro)',
            display:     'flex',
            alignItems:  'center',
            justifyContent: 'center',
            border:      '1.5px solid var(--bg)',
          }}>C</div>
        )}
        {/* S31 (MD-12): optional; marks an incoming player not yet confirmed */}
        {pending === 'in' && (
          <div data-testid={`pending-in-${player.id}`} style={{
            position: 'absolute', top: -7, left: -7, padding: '0 3px', borderRadius: 3,
            background: 'var(--accent)', color: '#fff', fontFamily: 'Archivo Black, sans-serif',
            fontSize: 9, lineHeight: '13px', border: '1.5px solid var(--bg)',
          }}>IN</div>
        )}
      </div>
    );
  }

  return (
    <div role="button" tabIndex={0} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); (() => onClick(player))(e); } }}
      data-testid={`token-${player.id}`} data-position={player.position}
      onClick={() => onClick(player)}
      style={{
        position:       'absolute',
        left:           `${x}%`,
        top:            `${y}%`,
        transform:      'translate(-50%, -50%)',
        display:        'flex',
        alignItems:     'center',
        gap:            10,
        padding:        '8px 12px 8px 10px',
        background:     'var(--card)',
        border:         `1px solid ${isSelected ? 'var(--accent)' : 'var(--rule)'}`,
        borderRadius:   4,
        minWidth:       148,
        maxWidth:       `calc(${slot}% - 6px)`,
        cursor:         'pointer',
        zIndex:         10,
        userSelect:     'none',
        boxSizing:      'border-box',
      }}
    >
      {/* Number badge */}
      <div style={{
        width:           36,
        height:          36,
        flexShrink:      0,
        display:         'flex',
        alignItems:      'center',
        justifyContent:  'center',
        background:      isCaptain ? 'var(--gold)' : 'transparent',
        border:          `1.5px solid ${isCaptain ? 'var(--gold)' : 'var(--accent)'}`,
        color:           isCaptain ? 'var(--bg)' : 'var(--accent)',
        fontFamily:      'Archivo Black, sans-serif',
        fontSize: 'var(--fs-body)',
      }}>
        {no}
      </div>

      {/* Name + sub-line */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {/* Status dot */}
          <div style={{ width: 7, height: 7, borderRadius: '50%', background: sc, flexShrink: 0 }} />
          <span style={{
            fontFamily:     'Archivo Black, sans-serif',
            fontSize: 'var(--fs-body)',
            letterSpacing:  '-0.01em',
            textTransform:  'uppercase',
            color:          'var(--paper)',
            whiteSpace:     'nowrap',
            overflow:       'hidden',
            textOverflow:   'ellipsis',
          }}>
            {surname}
          </span>
        </div>
        <div style={{
          display:       'flex',
          alignItems:    'center',
          gap:           4,
          fontFamily:    'JetBrains Mono, monospace',
          fontSize: 'var(--fs-micro)',
          color:         'var(--mute)',
          letterSpacing: '.14em',
          marginTop:     2,
        }}>
          <ClubCrest name={player.club} size={14} />
          {club} · {pts} PTS
        </div>
        {player.fixtureStatus && (
          <div style={{
            fontFamily:    'JetBrains Mono, monospace',
            fontSize: 'var(--fs-micro)',
            color:         player.fixtureStatus.color,
            letterSpacing: '.1em',
            marginTop:     1,
            overflow:      'hidden',
            textOverflow:  'ellipsis',
            whiteSpace:    'nowrap',
          }}>
            {player.fixtureStatus.label}
          </div>
        )}
        {player.clubEliminated && (
          <div style={{
            fontFamily:    'JetBrains Mono, monospace',
            fontSize: 'var(--fs-micro)',
            fontWeight:    800,
            color:         'var(--danger)',
            letterSpacing: '.1em',
            marginTop:     1,
            overflow:      'hidden',
            textOverflow:  'ellipsis',
            whiteSpace:    'nowrap',
          }}>
            ELIMINATED
          </div>
        )}
      </div>

      {/* Captain badge */}
      {isCaptain && (
        <div style={{
          position:       'absolute',
          top:            -7,
          right:          -7,
          width:          18,
          height:         18,
          borderRadius:   '50%',
          background:     'var(--gold)',
          color:          'var(--bg)',
          fontFamily:     'Archivo Black, sans-serif',
          fontSize: 'var(--fs-micro)',
          display:        'flex',
          alignItems:     'center',
          justifyContent: 'center',
          border:         '2px solid var(--bg)',
        }}>
          C
        </div>
      )}
      {/* S31 (MD-12): optional; marks an incoming player not yet confirmed */}
      {pending === 'in' && (
        <div data-testid={`pending-in-${player.id}`} style={{
          position: 'absolute', top: -7, left: -7, padding: '0 3px', borderRadius: 3,
          background: 'var(--accent)', color: '#fff', fontFamily: 'Archivo Black, sans-serif',
          fontSize: 9, lineHeight: '13px', border: '1.5px solid var(--bg)',
        }}>IN</div>
      )}
    </div>
  );
}

// ── PitchView ─────────────────────────────────────────────────────────────────
export default function PitchView({
  squad,
  onPlayerClick,
  selectedPlayerId,
  variant = 'desktop',   // 'desktop' | 'mobile' | 'compact'
  matchdayLabel = '',
  pendingMarks,          // S31 (MD-12): optional { [playerId]: 'in' }
}) {
  const isCompact = variant === 'compact';
  const insetRef = useRef(null);
  const [pitchWidth, setPitchWidth] = useState(null);

  // The full-size HybridToken is 148px wide, positioned by x% within the inset
  // pitch surface — on a narrow viewport (or a narrow column on desktop), a
  // 4- or 5-wide row's spacing can be less than 148px, so neighbouring tokens
  // overlap. Watch the actual rendered width and fall back to the narrow
  // `compact` token style whenever the tightest row wouldn't fit.
  useEffect(() => {
    const el = insetRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setPitchWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Group players by position, build token list with absolute x/y + sequential number
  const { tokens, byPos, formation } = buildPitchTokens(squad.players, squad.captainId);

  // Tightest gap (in % of pitch width) between neighbouring tokens across all rows.
  const rowCounts = [byPos.GK.length, byPos.DEF.length, byPos.MID.length, byPos.FWD.length].filter(n => n > 1);
  const minGapPercent = rowCounts.length
    ? Math.min(...rowCounts.map(n => {
        const xs = xPositions(n);
        return Math.min(...xs.slice(1).map((v, i) => v - xs[i]));
      }))
    : null;
  // The full token grows with its fixture line to ~185px (minWidth 148), so a 5-man
  // row on a 1280 screen overlapped (owner 2026-11-21). Footprint = real width + a gap.
  const TOKEN_FOOTPRINT = 190;
  const useCompactTokens = isCompact || (
    pitchWidth != null && minGapPercent != null && (pitchWidth * minGapPercent) / 100 < TOKEN_FOOTPRINT
  );

  // Outer container sizing
  const outerStyle = isCompact
    ? { position: 'relative', width: '100%', height: 220, background: '#2a5035', padding: '12px 16px 14px' }
    : variant === 'desktop'
    ? { flex: 1, position: 'relative', background: '#2a5035', padding: '28px 40px 32px' }
    : {
        position:    'relative',
        width:       '100%',
        aspectRatio: '3/2',
        background:  '#2a5035',
        padding:     '16px 20px 20px',
      };

  const insetStyle = isCompact
    ? { position: 'absolute', inset: '12px 16px 14px' }
    : variant === 'desktop'
    ? { position: 'absolute', inset: '28px 40px 32px' }
    : { position: 'absolute', inset: '16px 20px 20px' };

  return (
    <div
      data-testid="pitch-view"
      data-tour="squad-pitch"
      style={outerStyle}
    >
      <div
        ref={insetRef}
        style={{
          ...insetStyle,
          background:   'linear-gradient(180deg, #3d6e4a 0%, #2a5035 100%)',
          borderRadius: 8,
          overflow:     'hidden',
          boxShadow:    'inset 0 0 0 1px var(--rule)',
        }}
      >

        {/* ── Lane lines ─────────────────────────────────────────── */}
        {[22, 46, 70, 92].map(y => (
          <div key={y} style={{
            position:   'absolute',
            left:       24,
            right:      24,
            top:        `${y}%`,
            height:     1,
            background: 'var(--pitch-line)',
          }} />
        ))}

        {/* ── Depth bands ────────────────────────────────────────── */}
        {[34, 58, 81].map(y => (
          <div key={`band-${y}`} style={{
            position:   'absolute',
            left:       0,
            right:      0,
            top:        `${y}%`,
            height:     '12%',
            background: 'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, transparent 100%)',
            pointerEvents: 'none',
          }} />
        ))}

        {/* ── Lane labels (on top of lines) ──────────────────────── */}
        {[
          { y: 22, label: 'FWD' },
          { y: 46, label: 'MID' },
          { y: 70, label: 'DEF' },
          { y: 92, label: 'GK'  },
        ].map(l => (
          <div key={l.label} style={{
            position:      'absolute',
            left:          18,
            top:           `${l.y}%`,
            transform:     'translateY(-50%)',
            fontFamily:    'JetBrains Mono, monospace',
            fontSize: 'var(--fs-micro)',
            color:         'var(--on-pitch-mid)',
            background:    'rgba(0,0,0,0.3)',
            padding:       '2px 4px',
            letterSpacing: '.18em',
            zIndex:        5,
          }}>
            {l.label}
          </div>
        ))}

        {/* ── Centre accent: halfway line + circle ───────────────── */}
        <div style={{
          position:   'absolute',
          left:       '10%',
          right:      '10%',
          top:        '50%',
          height:     1,
          background: 'var(--pitch-line)',
        }} />
        <div style={{
          position:     'absolute',
          left:         '50%',
          top:          '50%',
          transform:    'translate(-50%,-50%)',
          width:        160,
          height:       160,
          borderRadius: '50%',
          border:       '1px solid var(--pitch-line-strong)',
        }} />

        {/* ── Fixture context strip ───────────────────────────────── */}
        <div style={{
          position:        'absolute',
          top:             14,
          left:            18,
          right:           18,
          display:         'flex',
          justifyContent:  'space-between',
          zIndex:          5,
          pointerEvents:   'none',
        }}>
          <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 'var(--fs-micro)', color: 'var(--mute)', letterSpacing: '.22em' }}>
            STARTING XI · {formation}
          </div>
          {matchdayLabel && (
            <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 'var(--fs-micro)', color: 'var(--mute)', letterSpacing: '.22em' }}>
              {matchdayLabel}
            </div>
          )}
        </div>

        {/* ── Player tokens ───────────────────────────────────────── */}
        {tokens.map(({ player, no, x, y, slot, isCaptain }) => (
          <HybridToken
            key={player.id}
            player={player}
            no={no}
            x={x}
            y={y}
            slot={slot}
            isCaptain={isCaptain}
            onClick={() => (onPlayerClick ?? (() => {}))(player)}
            isSelected={selectedPlayerId === player.id}
            compact={useCompactTokens}
            pending={pendingMarks?.[player.id]}
          />
        ))}
      </div>
    </div>
  );
}
