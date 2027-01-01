// What a chat shows of a bet link: a title, a line and a picture. Used by middleware.js and api/bet-picture.js,
// which run on Vercel, so nothing of the browser here.

// Programs that read a link to show it in a chat. An app that opens the page for a person names a browser first.
const READS_LINKS = /^WhatsApp\/|facebookexternalhit|facebot|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|skypeuripreview/i;
export const readsLinks = userAgent => READS_LINKS.test(userAgent ?? '');

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const betIn = path => {
  const id = path.match(/^\/bet\/([^/]+)\/?$/)?.[1];
  return id && ID.test(id) ? id : null;
};

/** What the page behind the link shows to everybody who has it. Null: no such bet, or not open any more. */
export async function readOpenBet(id, { url, key, signal }) {
  if (!ID.test(id ?? '') || !url || !key) return null;
  const answer = await fetch(`${url}/rest/v1/rpc/get_bet_invite_preview`, {
    method: 'POST', signal, body: JSON.stringify({ p_bet_id: id }),
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
  });
  return answer.ok ? (await answer.json()) ?? null : null;
}

export const asks = bet => `${bet.sender ?? 'A friend'} asks ${bet.clubhouse}`;

const safe = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** The page of the app, with this bet in place of the general words and picture. */
export function withBet(page, bet, address) {
  const { origin } = new URL(address);
  const tags = { 'og:title': bet.question, 'og:description': `${asks(bet)}. Tap to answer.`, 'og:image': `${origin}/api/bet-picture?bet=${bet.bet_id}`, 'og:image:width': '1200', 'og:image:height': '630', 'og:url': address };
  return page
    .replace(/<meta property="og:[^>]*>\s*/g, '')
    .replace('</head>', () => `${Object.entries(tags).map(([name, text]) => `<meta property="${name}" content="${safe(text)}" />`).join('\n')}\n</head>`);
}
