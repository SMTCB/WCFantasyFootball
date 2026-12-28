import { nameForSeason } from '../../lib/groupsHere';

/**
 * A group plays one season. When a newer one is being played, this leads to it:
 * to the group of that season if there is one, or to the form to make it.
 * @param {{name: string, season: number, mine: boolean}} group - the group that is open
 * @param {number|null} current - the season being played
 * @param {{id: string, name: string, season: number}|undefined} next - the group of the new season
 */
export default function NextSeason({ group, current, next, onOpen, onStart, className }) {
  if (!group || !current || current <= group.season) return null;
  if (next) return <button type="button" className={className} onClick={() => onOpen(next.id)}>Open {next.name}</button>;
  if (group.mine) {
    return <button type="button" className={className} onClick={() => onStart(nameForSeason(group.name, current))}>Start the {current} season</button>;
  }
  return <p style={{ margin: 0, fontSize: 'var(--fs-label)' }}>The {current} season needs a new league. Whoever runs this one can start it, and share its code with you.</p>;
}
