// Draws dark_mode.svg and light_mode.svg from card.json, the ASCII art and live activity totals.
import { readFileSync, writeFileSync } from 'node:fs';
import { readActivity } from './activity.mjs';
import { languageRows } from './languages.mjs';

const COLS = 60, CHAR = 9.6, LINE = 20, TOP = 30, ART_X = 15, ART_COLS = 58, ART_CHAR = 364.8 / ART_COLS, ART_LINE = 500 / 38, TEXT_X = 392, WIDTH = 985;
const THEMES = {
  dark: { bg: '#161b22', text: '#c9d1d9', key: '#ffa657', value: '#a5d6ff', dots: '#616e7f', add: '#3fb950', del: '#f85149' },
  light: { bg: '#f6f8fa', text: '#24292f', key: '#953800', value: '#0a3069', dots: '#8c959f', add: '#1a7f37', del: '#cf222e' },
};

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const font = readFileSync(new URL('../assets/jetbrains-mono-subset.woff2', import.meta.url)).toString('base64');
const escape = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const span = (style, text) => ({ style, text });
const format = (n) => n.toLocaleString('en-US');
const length = (spans) => spans.reduce((sum, s) => sum + s.text.length, 0);

function uptime(since, now = new Date()) {
  const start = new Date(since);
  const months = (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + now.getUTCMonth() - start.getUTCMonth()
    - (now.getUTCDate() < start.getUTCDate() ? 1 : 0);
  const unit = (n, name) => `${n} ${name}${n === 1 ? '' : 's'}`;
  return `${unit(Math.floor(months / 12), 'year')}, ${unit(months % 12, 'month')}`;
}

function pair(key, values, width) {
  const names = key.split('.').flatMap((part, i) => (i ? [span('text', '.'), span('key', part)] : [span('key', part)]));
  const head = [...names, span('text', ':')];
  const dots = width - length(head) - length(values) - 2;
  if (dots < 1) throw new Error(`"${key}" is ${1 - dots} characters too long for the card`);
  return [...head, span('dots', ` ${'.'.repeat(dots)} `), ...values];
}

const bullet = span('dots', '. ');
const row = (key, values) => [bullet, ...pair(key, values, COLS - 2)];
const rule = (title) => [span('text', `${title} -${'—'.repeat(COLS - title.length - 5)}-—-`)];

function statRows(s) {
  const left = 30, right = COLS - 2 - left - 3;
  const value = (n) => [span('value', format(n))];
  const twoUp = (a, b) => [bullet, ...pair(...a, left), span('text', ' | '), ...pair(...b, right)];
  return [
    twoUp(['Repos', value(s.repos)], ['Issues', value(s.issues)]),
    twoUp(['Commits', value(s.commits)], ['Last 30 Days', value(s.month)]),
    row('Pull Requests', [...value(s.pulls), span('text', ' {'), span('key', 'Merged'), span('text', ': '), ...value(s.merged), span('text', '}')]),
    row('Lines of Code', [...value(s.added - s.deleted), span('text', ' ( '), span('add', `${format(s.added)}++`),
      span('text', ', '), span('del', `${format(s.deleted)}--`), span('text', ' )')]),
  ];
}

function cardLines(card, stats) {
  const lines = [rule(card.title)];
  for (const { heading, rows } of card.sections) {
    if (heading) lines.push([], rule(`- ${heading}`));
    const filled = rows.flatMap((item) => (item === 'languages' ? languageRows(card.languages, stats.languages) : [item]));
    for (const item of filled) lines.push(item ? row(item[0], [span('value', item[1].replace('{uptime}', uptime(card.joined)))]) : [bullet]);
  }
  return [...lines, [], rule('- GitHub Stats'), ...statRows(stats)];
}

function draw(theme, art, lines) {
  const colors = THEMES[theme];
  const height = TOP + (lines.length - 1) * LINE + 20;
  const artTop = (height - (art.length - 1) * ART_LINE + ART_CHAR) / 2;
  const css = Object.entries(colors).filter(([name]) => name !== 'bg').map(([name, color]) => `.${name}{fill:${color}}`).join('');
  // A fixed length per line keeps the columns straight when GitHub scales the card or the font is missing.
  const text = (x, y, width, body) => (width ? `<text x="${x}" y="${y.toFixed(1)}" textLength="${width.toFixed(1)}">${body}</text>` : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="Card,Consolas,Menlo,'DejaVu Sans Mono',monospace" font-size="16">
<style>@font-face{font-family:Card;src:url(data:font/woff2;base64,${font}) format('woff2')}text{white-space:pre;text-rendering:geometricPrecision;fill:${colors.text}}${css}</style>
<rect width="${WIDTH}" height="${height}" rx="15" fill="${colors.bg}"/>
<g font-size="${(ART_CHAR / 0.6).toFixed(2)}">
${art.map((line, i) => text(ART_X, artTop + i * ART_LINE, line.length * ART_CHAR, escape(line))).join('\n')}
</g>
${lines.map((spans, i) => text(TEXT_X, TOP + i * LINE, length(spans) * CHAR, spans.map((s) => `<tspan class="${s.style}">${escape(s.text)}</tspan>`).join(''))).join('\n')}
</svg>
`;
}

const card = JSON.parse(read('card.json'));
const stats = await readActivity(card);
const lines = cardLines(card, stats);
for (const theme of Object.keys(THEMES)) {
  const art = read(`assets/${card.portrait}-${theme}.txt`).trimEnd().split('\n');
  writeFileSync(new URL(`../${theme}_mode.svg`, import.meta.url), draw(theme, art, lines));
}
console.log(JSON.stringify(stats));
