// The picture a chat shows with a bet link: the question and its answers. Nothing in it can change or runs
// out (no time, no number of people), because a chat keeps the first picture it gets.
import { readFile } from 'node:fs/promises';
import { ImageResponse, getResvgRasterizer } from '@vercel/og';
import { asks, readOpenBet } from '../src/lib/linkPreview.js';

const INK = '#18202E', PAPER = '#F7F3ED', SOFT = '#4B5568', GOLD = '#B8720E', GOLD_TEXT = '#925A0A';
const SHOWN = 3; // answers: with "and so many more" they fit on one line

const box = (style, children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });
// The fonts have no emoji, and fetching their drawings from elsewhere can fail. They stay in the title next to the picture.
const words = text => text.replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\uFE0F|\u200D|\u20E3/gu, '').replace(/\s+/g, ' ').trim();
const clip = (text, most) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

const seat = {
  type: 'svg', props: { width: 108, height: 108, viewBox: '0 0 64 64', children: [
    { type: 'path', props: { d: 'M43.57 18.21A18 18 0 1 0 43.57 45.79', fill: 'none', stroke: INK, strokeWidth: 10, strokeLinecap: 'round' } },
    { type: 'circle', props: { cx: 51, cy: 32, r: 5.5, fill: GOLD } },
  ] },
};

function picture(bet) {
  const question = words(bet.question);
  const size = [[32, 104], [60, 84], [95, 66], [Infinity, 50]].find(([most]) => question.length <= most)[1];
  const answers = (bet.options ?? []).map(o => words(o.label) || '?');
  const two = answers.length < 3;
  const more = answers.length - SHOWN;
  const pill = text => box({ border: `5px solid ${GOLD}`, borderRadius: 60, background: '#fff', color: GOLD_TEXT, padding: two ? '10px 40px' : '10px 30px', fontSize: two ? 54 : 38, fontWeight: 700 }, text);
  return box({ width: '100%', height: '100%', boxSizing: 'border-box', flexDirection: 'column', justifyContent: 'space-between', background: PAPER, color: INK, padding: '60px 72px 48px', fontFamily: 'Archivo' }, [
    box({ fontFamily: 'Archivo Black', fontSize: size, lineHeight: 1.08, letterSpacing: '-0.02em', maxHeight: 290, overflow: 'hidden', wordBreak: 'break-word' }, question),
    box({ flexDirection: 'column' }, [
      box({ gap: 20 }, [
        ...answers.slice(0, SHOWN).map(a => pill(clip(a, two ? 14 : 11))), ...(more > 0 ? [pill(`+${more}`)] : []),
      ]),
      box({ justifyContent: 'space-between', alignItems: 'center', fontSize: 44, fontWeight: 500, color: SOFT }, [clip(words(asks(bet)), 42), seat]),
    ]),
  ]);
}

const font = name => readFile(new URL(`./_fonts/${name}.ttf`, import.meta.url));

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  try {
    const bet = await readOpenBet(searchParams.get('bet'), { url: process.env.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_ANON_KEY });
    if (bet) {
      const [medium, bold, black] = await Promise.all(['Archivo-Medium', 'Archivo-Bold', 'ArchivoBlack'].map(font));
      const drawn = new ImageResponse(picture(bet), {
        width: 1200, height: 630, rasterizer: getResvgRasterizer,
        fonts: [{ name: 'Archivo', data: medium, weight: 500 }, { name: 'Archivo', data: bold, weight: 700 }, { name: 'Archivo Black', data: black, weight: 400 }],
      });
      // Waited for, so a drawing that fails is not half sent.
      return new Response(await drawn.arrayBuffer(), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' } });
    }
  } catch (e) {
    console.error('bet picture not drawn:', e.message);
  }
  return Response.redirect(`${origin}/brand/clubhouse-link-preview.png`, 302);
}
