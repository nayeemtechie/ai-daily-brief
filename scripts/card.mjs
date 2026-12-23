// The 1200 x 630 share image shown when a link is posted, as a standalone HTML page.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const font = f => `data:font/woff2;base64,${readFileSync('src/fonts/' + f).toString('base64')}`;
const icon = readFileSync('src/icon.svg', 'utf8').replace('<svg ', '<svg width="64" height="64" ').replace('fill="#0a2540"', 'fill="#17395c"');
const css = `
@font-face{font-family:Schibsted;src:url(${font('schibsted-grotesk-latin-wght-normal.woff2')});font-weight:400 900}
@font-face{font-family:Plex;src:url(${font('ibm-plex-sans-latin-wght-normal.woff2')});font-weight:100 700}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#0a2540;color:#fff;font:500 30px/1.3 Plex;padding:56px 64px;display:grid;grid-template-rows:auto 1fr auto}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:40px}
.name{display:flex;align-items:center;gap:20px;font:800 38px/1 Schibsted;letter-spacing:-.02em}
.name small{font:500 28px/1 Plex;letter-spacing:0;color:#d5e2ee;margin-left:8px}
.date{color:#8fd3ff}
h1{align-self:center;font:800 76px/1.06 Schibsted;letter-spacing:-.03em;text-wrap:balance;max-width:1060px}
h1.mid{font-size:68px}h1.long{font-size:60px}
footer{border-top:2px solid #2b4967;padding-top:26px;color:#d5e2ee;justify-content:flex-start}
footer b{color:#fff;font-weight:600}`;

export function card({ esc, name, byline, date, headline, foot }) {
  const size = headline.length > 78 ? 'long' : headline.length > 52 ? 'mid' : '';
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><style>${css}</style><body>
<header><div class="name">${icon}<span>${esc(name)} <small>${esc(byline)}</small></span></div><div class="date">${esc(date)}</div></header>
<h1 class="${size}">${esc(headline)}</h1>
<footer><p>${foot}</p></footer></body></html>`;
  return { html, hash: createHash('sha256').update(html).digest('hex').slice(0, 10) };
}
