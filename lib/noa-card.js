// The script as a picture, for WhatsApp: what is seen on the right, what is heard on the left, one row for each
// part of the script. A block of starred text reads like a draft; a drawn page reads like the film is already
// being made. Drawn with sharp, whose text engine shapes and wraps Hebrew, so no browser is needed.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

export const cardEnabled = () => process.env.NOA_SCRIPT_IMAGE !== 'off';

// The text engine reads its settings once, the first time it draws. A server has none, so it is pointed at ours
// before that: the folder of the fonts below, and nothing else.
process.env.FONTCONFIG_FILE ||= fileURLToPath(new URL('./fonts/fonts.conf', import.meta.url));

// Each file is named in full so that the build takes it along with the function.
const fonts = {
  sans: { family: 'Heebo', file: fileURLToPath(new URL('./fonts/Heebo_400Regular.ttf', import.meta.url)) },
  bold: { family: 'Heebo Bold', file: fileURLToPath(new URL('./fonts/Heebo_700Bold.ttf', import.meta.url)) },
  black: { family: 'Heebo Black', file: fileURLToPath(new URL('./fonts/Heebo_900Black.ttf', import.meta.url)) },
  serif: { family: 'Frank Ruhl Libre Medium', file: fileURLToPath(new URL('./fonts/FrankRuhlLibre_500Medium.ttf', import.meta.url)) },
  display: { family: 'Frank Ruhl Libre Black', file: fileURLToPath(new URL('./fonts/FrankRuhlLibre_900Black.ttf', import.meta.url)) },
};
const color = { bottle: '#0c2a1e', moss: '#17402f', lime: '#ccff33', cream: '#f6ecd6', dim: '#cdc7b0', ink: '#0a1f16', tint: '#e9dfc4', soft: '#43574d', line: '#d9cfb6' };
const W = 1080, M = 60;

const esc = text => String(text).replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const plain = text => String(text ?? '').replace(/[*\u2063\u200e\u200f]/gu, '').replace(/[ \t]+/gu, ' ');
// Every line is marked right-to-left, so a line that opens with a digit or a Latin word still sits on the right.
const rtl = text => plain(text).split('\n').map(line => line.trim()).filter(Boolean).map(line => '\u200F' + line).join('\n');

// The parts of a script, as she wrote them: an empty line between one part and the next.
export const scriptParts = script => String(script || '').split(/\n[ \t]*\n+/u).map(part => rtl(part).replaceAll('\u200F', '')).filter(Boolean);
// The rows of the picture. What is seen comes along only when there is a line of it for every part; a script with
// no parts, or with a different count, is drawn as the words alone rather than with rows that do not match.
export function scriptBeats(script, screen = []) {
  let parts = scriptParts(script);
  const shown = (Array.isArray(screen) ? screen : []).map(line => plain(line).replace(/\s+/gu, ' ').trim()).filter(Boolean);
  // No empty lines, but a line of the screen for every line of the script: each line is a part.
  if (parts.length === 1 && shown.length > 1 && parts[0].split('\n').length === shown.length) parts = parts[0].split('\n');
  const matched = shown.length === parts.length && parts.length > 1;
  // Words alone still come in a few rows, never as one wall of text.
  if (!matched && parts.length === 1) {
    const lines = parts[0].split('\n'), size = Math.ceil(lines.length / Math.min(5, Math.max(1, Math.ceil(lines.length / 2))));
    parts = [];
    for (let i = 0; i < lines.length; i += size) parts.push(lines.slice(i, i + size).join('\n'));
  }
  return parts.slice(0, 8).map((say, i) => matched ? { say, show: shown[i] } : { say });
}

async function words(text, { font, size, fill, width, spacing = 0, letter = 0 }) {
  const span = '<span foreground="' + fill + '"' + (letter ? ' letter_spacing="' + letter * 1024 + '"' : '') + '>' + esc(rtl(text)) + '</span>';
  const { data, info } = await sharp({ text: { text: span, font: font.family + ' ' + size, fontfile: font.file, width, rgba: true, spacing } })
    .png().toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, height: info.height };
}
// The text engine learns of a font file the first time it is handed one, and two drawings that start together can
// miss each other's file. So every file is handed over once, one after another, before anything is drawn.
let ready;
const loadFonts = () => ready ||= (async () => {
  for (const font of Object.values(fonts))
    await sharp({ text: { text: '\u200Fא', font: font.family + ' 12', fontfile: font.file, rgba: true } }).raw().toBuffer();
})();

// Returns {data, width, height}: a PNG, 1080 wide and as tall as the script needs.
export async function scriptCard({ business = '', beats = [] }) {
  await loadFonts();
  const rowsIn = beats.filter(beat => beat?.say).slice(0, 8);
  if (!rowsIn.length) throw new Error('no_script');
  const columns = rowsIn.every(beat => beat.show);
  const title = plain(business).replace(/\s+/gu, ' ').trim().slice(0, 60) || 'התסריט שלך';
  const layers = [], shapes = [];
  // Hebrew starts on the right, so a block is placed by its right edge.
  const put = (block, right, top) => { layers.push({ input: block.input, left: Math.round(right - block.width), top: Math.round(top) }); return top + block.height; };
  let y;

  /* The top: whose script this is */
  const [mark, chip, name, sub] = await Promise.all([
    words('FRONT', { font: fonts.black, size: 30, fill: color.cream, width: 300, letter: 5 }),
    words('תסריט לפרסומת', { font: fonts.bold, size: 25, fill: color.ink, width: 400 }),
    words(title, { font: fonts.display, size: title.length > 30 ? 66 : title.length > 20 ? 80 : 96, fill: color.cream, width: W - 2 * M, spacing: -4 }),
    words('כ־40 שניות. מי שמדברת: נועה.', { font: fonts.sans, size: 30, fill: color.dim, width: W - 2 * M }),
  ]);
  const chipW = chip.width + 36, chipH = 48;
  shapes.push({ x: W - M - chipW, y: 58, w: chipW, h: chipH, r: 8, fill: color.lime });
  put(chip, W - M - 18, 58 + (chipH - chip.height) / 2);
  layers.push({ input: mark.input, left: M, top: Math.round(58 + (chipH - mark.height) / 2) });
  y = put(name, W - M, 150) + 22;
  y = put(sub, W - M, y) + 56;
  const headEnd = Math.round(y);

  /* The rows */
  const numW = 48, gap = 18, pad = 16, bar = 6, seeW = columns ? 322 : 0;
  const seeRight = W - M - numW - gap, hearRight = columns ? seeRight - seeW - gap - bar - gap : seeRight;
  y += 34;
  if (columns) {
    const [seen, heard] = await Promise.all([
      words('מה רואים על המסך', { font: fonts.bold, size: 26, fill: color.moss, width: seeW + 40 }),
      words('מה שומעים', { font: fonts.bold, size: 26, fill: color.moss, width: 400 }),
    ]);
    put(seen, seeRight, y);
    y = put(heard, hearRight, y) + 20;
  }
  const rows = await Promise.all(rowsIn.map(async (beat, i) => {
    const [num, see, hear] = await Promise.all([
      words(String(i + 1), { font: fonts.bold, size: 26, fill: color.cream, width: numW }),
      columns ? words(beat.show, { font: fonts.sans, size: 29, fill: color.soft, width: seeW - 2 * pad, spacing: 4 }) : null,
      words(beat.say, { font: fonts.serif, size: 40, fill: color.ink, width: hearRight - M, spacing: 6 }),
    ]);
    return { num, see, hear };
  }));
  for (const row of rows) {
    shapes.push({ x: M, y, w: W - 2 * M, h: 2, r: 0, fill: color.line });
    const top = y + 26, seeH = row.see ? row.see.height + 2 * pad : 0, height = Math.max(row.hear.height + 8, seeH, numW);
    shapes.push({ circle: true, cx: W - M - numW / 2, cy: top + numW / 2, r: numW / 2, fill: color.moss });
    layers.push({ input: row.num.input, left: Math.round(W - M - numW / 2 - row.num.width / 2), top: Math.round(top + (numW - row.num.height) / 2) });
    if (row.see) {
      shapes.push({ x: seeRight - seeW, y: top, w: seeW, h: seeH, r: 6, fill: color.tint });
      put(row.see, seeRight - pad, top + pad);
      shapes.push({ x: hearRight + gap, y: top, w: bar, h: height, r: 0, fill: color.moss });
    }
    put(row.hear, hearRight, top + 2);
    y = top + height + 26;
  }
  shapes.push({ x: M, y, w: W - 2 * M, h: 2, r: 0, fill: color.line });
  y += 44;
  const bodyEnd = Math.round(y);

  /* The bottom: how to approve. Worded for a man and for a woman alike. */
  const [ask, safe, mark2] = await Promise.all([
    words('מתאים? כותבים לי ״מאשר״ כאן בצ׳אט.', { font: fonts.black, size: 44, fill: color.lime, width: W - 2 * M, spacing: 2 }),
    words('משלמים רק אחרי שאישרת את התסריט.', { font: fonts.sans, size: 28, fill: color.cream, width: W - 2 * M }),
    words('FRONT', { font: fonts.black, size: 26, fill: color.dim, width: 300, letter: 5 }),
  ]);
  y = put(ask, W - M, y + 48) + 16;
  y = put(safe, W - M, y);
  layers.push({ input: mark2.input, left: M, top: Math.round(y - mark2.height) });
  const H = Math.round(y + 56);

  const back = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '">' +
    '<rect width="' + W + '" height="' + H + '" fill="' + color.cream + '"/>' +
    '<rect width="' + W + '" height="' + headEnd + '" fill="' + color.bottle + '"/>' +
    '<rect y="' + bodyEnd + '" width="' + W + '" height="' + (H - bodyEnd) + '" fill="' + color.bottle + '"/>' +
    shapes.map(s => s.circle ? '<circle cx="' + s.cx + '" cy="' + Math.round(s.cy) + '" r="' + s.r + '" fill="' + s.fill + '"/>'
      : '<rect x="' + Math.round(s.x) + '" y="' + Math.round(s.y) + '" width="' + Math.round(s.w) + '" height="' + Math.round(s.h) + '" rx="' + s.r + '" fill="' + s.fill + '"/>').join('') + '</svg>';
  // No transparency in what is sent: WhatsApp shows a see-through picture on its own background.
  const data = await sharp(Buffer.from(back)).composite(layers).flatten({ background: color.cream }).png({ compressionLevel: 9 }).toBuffer();
  return { data, width: W, height: H, columns };
}
