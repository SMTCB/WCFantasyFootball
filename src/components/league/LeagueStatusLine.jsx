// The most urgent thing about the draft or my squad, one line at a time.
import StatusBar from '../ui/StatusBar';
import { leagueStatus } from '../../lib/leagueStatus';

export default function LeagueStatusLine({ onGo, ...about }) {
  const status = leagueStatus(about);
  if (!status) return null;
  const [label, place] = status.go;
  return (
    <StatusBar tone={status.tone} action={
      <button className="hit-44" onClick={() => onGo(place)} style={{ background: 'none', border: 'none', color: 'inherit', font: 'inherit', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>{label} →</button>
    }>{status.text}</StatusBar>
  );
}
