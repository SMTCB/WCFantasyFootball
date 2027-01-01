// Draws a result (lib/resultCard) as a square picture for a chat.
const SIZE = 1080;
const EDGE = 76;
const WIDE = SIZE - 2 * EDGE;
const TITLE = '"Archivo Black", sans-serif';
const TEXT = 'Archivo, sans-serif';
const SEAT = 'M43.57 18.21A18 18 0 1 0 43.57 45.79';

// The fonts of the page. Without them, or after two seconds, it is drawn with what there is.
const fonts = () => Promise.race([
  Promise.all([`400 90px ${TITLE}`, `500 50px ${TEXT}`, `700 50px ${TEXT}`].map(f => document.fonts.load(f))).catch(() => {}),
  new Promise(done => setTimeout(done, 2000)),
]);

function lines(ctx, text, wide) {
  const out = [''];
  for (const word of text.split(/\s+/)) {
    const longer = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (ctx.measureText(longer).width <= wide || !out.at(-1)) out[out.length - 1] = longer;
    else out.push(word);
  }
  return out;
}

/** The biggest of `sizes` in which the text fits, in up to `most` lines; with `oneFirst` rather smaller than on more lines. In the last one it is cut off where it has to be. */
function fit(ctx, text, { weight = 400, family, sizes, most = 1, oneFirst, wide = WIDE }) {
  for (const [allowed, size] of [...(oneFirst ? [1] : []), most].flatMap(n => sizes.map(s => [n, s]))) {
    ctx.font = `${weight} ${size}px ${family}`;
    const rows = lines(ctx, text, wide);
    if (rows.length <= allowed && rows.every(r => ctx.measureText(r).width <= wide)) return { rows, size };
  }
  const size = sizes.at(-1); // the font is set to it by now
  const rows = lines(ctx, text, wide);
  const kept = rows.slice(0, most);
  return { size, rows: kept.map((row, i) => {
    let cut = row;
    const mark = i === most - 1 && rows.length > most ? '…' : '';
    if (ctx.measureText(cut + mark).width <= wide) return cut + mark;
    while (cut && ctx.measureText(`${cut}…`).width > wide) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
  }) };
}

export async function drawResult(card) {
  await fonts();
  const page = getComputedStyle(document.documentElement);
  const colour = name => page.getPropertyValue(name).trim();
  const dark = card.look === 'duel';
  const ink = colour(dark ? '--on-pitch' : '--paper');
  const soft = colour(dark ? '--on-pitch-mid' : '--text-2');
  const gold = colour(dark ? '--on-pitch-gold' : '--gold');

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colour(dark ? '--paper' : '--bg');
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Writes a block from its top edge down, and says where it ended.
  const write = (text, y, fill, how) => {
    const { rows, size } = fit(ctx, text, how);
    ctx.font = `${how.weight ?? 400} ${size}px ${how.family}`;
    ctx.fillStyle = fill;
    rows.forEach((row, i) => ctx.fillText(row, how.x ?? EDGE, y + size * (0.8 + i * 1.14)));
    return y + size * (1.14 * rows.length - 0.14);
  };
  const seat = (x, y) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.7, 1.7);
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.strokeStyle = ink;
    ctx.stroke(new Path2D(SEAT));
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(51, 32, 5.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  };

  seat(SIZE - EDGE - 97, SIZE - EDGE - 82);
  const foot = SIZE - EDGE - 48;
  if (card.foot) write(card.foot, foot, soft, { weight: 500, family: TEXT, sizes: [48], wide: WIDE - 150 });

  if (card.look === 'answer') {
    const top = write(card.top, EDGE, ink, { weight: 700, family: TEXT, sizes: [78, 66, 56, 48], most: 4 });
    const line = fit(ctx, card.line, { family: TITLE, sizes: [80, 70, 60], most: 2 });
    const from = foot - 64 - line.size * (1.14 * line.rows.length - 0.14);
    write(card.line, from, ink, { family: TITLE, sizes: [80, 70, 60], most: 2 });
    const how = { family: TITLE, sizes: card.big.length > 12 ? [170, 140, 116, 96, 80] : [280, 230, 190, 160, 130, 104], most: card.big.length > 12 ? 3 : 1 };
    const big = fit(ctx, card.big, how);
    const high = big.size * (1.14 * big.rows.length - 0.34);
    write(card.big, top + (from - top - high) / 2, gold, how);
    return canvas;
  }

  const top = write(card.top, EDGE, soft, { weight: 500, family: TEXT, sizes: [54, 46, 40], most: 2, oneFirst: true });
  const title = write(card.big, top + 34, ink, { family: TITLE, sizes: [104, 88, 74, 62], most: 2, oneFirst: true });
  if (card.score) {
    card.score.forEach((p, i) => {
      const column = { x: EDGE + i * (WIDE / 2), wide: WIDE / 2 - 30 };
      const end = write(String(p.points), title + 110, i ? soft : gold, { ...column, family: TITLE, sizes: [250, 200, 160, 120] });
      write(p.name, end + 50, i ? soft : ink, { ...column, weight: 500, family: TEXT, sizes: [62, 52, 44] });
    });
  }
  if (card.rows) {
    const rows = [...card.rows, ...(card.more ? [{ name: `and ${card.more} more` }] : [])];
    const high = Math.min(104, (foot - 30 - title - 50) / rows.length);
    const size = Math.min(62, high * 0.6);
    rows.forEach((row, i) => {
      const y = title + 50 + i * high;
      ctx.fillStyle = colour('--rule');
      ctx.fillRect(EDGE, y, WIDE, 3);
      const how = { weight: row.place === 1 ? 700 : 500, family: TEXT, sizes: [size] };
      const fill = row.place === 1 ? colour('--gold-text') : row.place ? ink : soft;
      const at = y + (high - size * 0.72) / 2 - size * 0.06;
      if (row.place) write(String(row.place), at, fill, how);
      write(row.name, at, fill, { ...how, x: EDGE + 84, wide: WIDE - 300 });
      if (row.place) {
        ctx.textAlign = 'right';
        write(String(row.points), at, fill, { ...how, x: SIZE - EDGE });
        ctx.textAlign = 'left';
      }
    });
  }
  return canvas;
}

/** The picture as a file to send or save, and as `src` to show. Not a blob address: the site does not allow those for pictures. */
export async function resultFile(card) {
  const canvas = await drawResult(card);
  const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('not drawn');
  return { file: new File([blob], 'clubhouse-result.png', { type: 'image/png' }), src: canvas.toDataURL('image/png') };
}
