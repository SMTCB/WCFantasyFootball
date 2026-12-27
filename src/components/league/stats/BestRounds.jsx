import { roundNo } from '../../../lib/roundReport';
import { Later, ManagerRow } from './parts';

export default function BestRounds({ best, meId, tag }) {
  if (!best.length) return <Later />;
  return best.map((m, i) => (
    <ManagerRow key={m.user_id} place={i + 1} manager={m} isMe={m.user_id === meId} tag={tag} value={m.points} unit={`pts · round ${roundNo(m.round)}`} />
  ));
}
