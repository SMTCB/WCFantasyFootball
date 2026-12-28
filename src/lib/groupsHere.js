/**
 * The tennis or Formula 1 groups to show in a Clubhouse. A group of another Clubhouse of mine
 * belongs on that Clubhouse's page. A group whose Clubhouse I am not in (joined with a code) has
 * no page of its own, so it shows everywhere. So does the group that is open.
 * @param {object[]} groups
 * @param {string} key - the name of a group's id: paddock_id or player_box_id
 * @param {object[]} links - which group is in which of my Clubhouses
 */
export function groupsHere(groups, key, links, circleId, openId) {
  if (!circleId) return groups;
  return groups.filter(group => {
    const clubhouses = links.filter(link => link[key] === group[key]).map(link => link.circle_id);
    return group[key] === openId || clubhouses.length === 0 || clubhouses.includes(circleId);
  });
}

/** "Baseline Crew 2026" becomes "Baseline Crew 2027", within the 40 characters of a name. */
export const nameForSeason = (name, season) => `${name.replace(/\s*\b20\d\d$/, '').slice(0, 35)} ${season}`;
