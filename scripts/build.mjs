// Turns editions/*.json into a static site in dist/. No dependencies.
// All internal links are relative, so the site works at any address or sub-path.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';

// Changes whenever the files change, so browsers never pair a new page with an old stylesheet or icon.
const stamp = f => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 8);
const cssV = stamp('src/style.css'), iconV = stamp('src/icon.svg');
const cfg = JSON.parse(readFileSync('site.config.json', 'utf8'));
const base = cfg.url.replace(/\/$/, '');
const editions = readdirSync('editions').filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(readFileSync('editions/' + f, 'utf8')));
const byDate = new Map(editions.map(e => [e.date, e]));
const newest = editions.at(-1);

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d, o) => new Date(d + 'T00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const long = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const short = d => fmt(d, { day: 'numeric', month: 'short' });
const STATUS = { available: 'Available now', 'rolling-out': 'Rolling out', preview: 'Preview', expected: 'Expected, not out yet', warning: 'Security warning' };

const page = ({ title, desc, path, root, body, here }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${base}/${path}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(cfg.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${base}/${path}">
<meta name="twitter:card" content="summary">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.name)}" href="${root}feed.xml">
<link rel="icon" href="${root}assets/icon.svg?v=${iconV}" type="image/svg+xml">
<link rel="stylesheet" href="${root}assets/style.css?v=${cssV}">
</head>
<body>
<a class="skip" href="#main">Skip to the news</a>
<header class="top">
<div class="wrap">
<a class="name" href="${root}index.html"><img src="${root}assets/icon.svg?v=${iconV}" alt="" width="28" height="28">${esc(cfg.name)}</a>
<nav aria-label="Site"><a href="${root}index.html"${here === 'latest' ? ' aria-current="page"' : ''}>Latest</a><a href="${root}archive/index.html"${here === 'archive' ? ' aria-current="page"' : ''}>All dates</a><a href="${root}feed.xml">RSS</a></nav>
</div>
</header>
${body}
<footer class="foot">
<div class="wrap"><p>Researched and written by Claude, an AI model made by Anthropic, one of the companies covered here. Follow the source links before you rely on a detail.</p></div>
</footer>
</body>
</html>
`;

function month(ym, current, root) {
  const [y, m] = ym.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells = Array(lead).fill('<td></td>');
  for (let d = 1; d <= days; d++) {
    const date = `${ym}-${String(d).padStart(2, '0')}`;
    cells.push(byDate.has(date)
      ? `<td><a href="${root}${date}/index.html"${date === current ? ' aria-current="page"' : ''} aria-label="${long(date)}">${d}</a></td>`
      : `<td>${d}</td>`);
  }
  while (cells.length % 7) cells.push('<td></td>');
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
  const heads = [['Mon', 'M'], ['Tue', 'T'], ['Wed', 'W'], ['Thu', 'T'], ['Fri', 'F'], ['Sat', 'S'], ['Sun', 'S']];
  return `<table class="month"><caption>${fmt(ym + '-01', { month: 'long', year: 'numeric' })}</caption>
<thead><tr>${heads.map(([a, b]) => `<th scope="col" abbr="${a}">${b}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function story(s, i) {
  return `<article class="story${i ? '' : ' lead'}" id="${s.id}">
<p class="meta"><b>${esc(s.vendor)}</b><span class="status ${s.status}">${STATUS[s.status]}</span><time datetime="${s.eventDate}">${short(s.eventDate)}</time></p>
<h2>${esc(s.headline)}</h2>
<p class="brief">${esc(s.brief)}</p>
<dl><div><dt>Why it matters</dt><dd>${esc(s.why)}</dd></div><div><dt>${s.status === 'warning' ? 'Who is affected' : 'Who gets it'}</dt><dd>${esc(s.who)}</dd></div></dl>
<div class="sources"><h3>Sources</h3><ul>${s.sources.map(c => `<li><a href="${esc(c.url)}" rel="noopener">${esc(c.title)}</a>${c.kind === 'press' ? ' <span>Press</span>' : ''}</li>`).join('')}</ul></div>
</article>`;
}

const minutes = e => Math.max(1, Math.round([e.summary, ...e.stories.flatMap(s => [s.headline, s.brief, s.why, s.who])].join(' ').split(/\s+/).length / 220));

function edition(e, root) {
  const i = editions.indexOf(e), prev = editions[i - 1], next = editions[i + 1];
  return `<div class="band">
<div class="wrap intro">
<div>
<h1>${fmt(e.date, { weekday: 'long' })}, <span>${fmt(e.date, { day: 'numeric', month: 'long', year: 'numeric' })}</span></h1>
<p class="summary">${esc(e.summary)}</p>
<p class="facts">${e.stories.length ? `${e.stories.length} ${e.stories.length === 1 ? 'story' : 'stories'}, ${minutes(e)} minute read` : 'Nothing major today'}</p>
${prev || next ? `<nav class="turn" aria-label="Other dates">${prev ? `<a rel="prev" href="${root}${prev.date}/index.html">Previous: ${short(prev.date)}</a>` : ''}${next ? `<a rel="next" href="${root}${next.date}/index.html">Next: ${short(next.date)}</a>` : ''}</nav>` : ''}
</div>
${e.stories.length > 1 ? `<nav class="glance" aria-label="Stories in this edition"><ul>${e.stories.map(s => `<li><a href="#${s.id}"><b>${esc(s.vendor)}</b><span>${esc(s.short ?? s.headline)}</span></a></li>`).join('')}</ul></nav>` : ''}
</div>
</div>
<div class="wrap layout">
<main id="main">
${e.stories.map(story).join('\n') || '<p class="quiet">No release or change met the bar for this edition.</p>'}
</main>
<aside class="rail">
${e.watch?.length ? `<section class="watch"><h2>Dates to watch</h2><ul>${e.watch.map(w => `<li><time datetime="${w.date}">${fmt(w.date, { day: 'numeric', month: 'long', year: 'numeric' })}</time><p>${esc(w.text)} <a href="${esc(w.url)}" rel="noopener">Source</a></p></li>`).join('')}</ul></section>` : ''}
<section><h2>Browse by date</h2>${month(e.date.slice(0, 7), e.date, root)}<p><a href="${root}archive/index.html">See all dates</a></p></section>
</aside>
</div>`;
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/assets', { recursive: true });
mkdirSync('dist/archive');
cpSync('src/fonts', 'dist/assets/fonts', { recursive: true });
cpSync('src/style.css', 'dist/assets/style.css');
cpSync('src/icon.svg', 'dist/assets/icon.svg');
writeFileSync('dist/.nojekyll', '');

for (const e of editions) {
  mkdirSync('dist/' + e.date);
  writeFileSync(`dist/${e.date}/index.html`, page({ title: `${long(e.date)} | ${cfg.name}`, desc: e.summary, path: e.date + '/', root: '../', body: edition(e, '../') }));
}
writeFileSync('dist/index.html', page({ title: `${cfg.name}: ${long(newest.date)}`, desc: newest.summary, path: '', root: '', here: 'latest', body: edition(newest, '') }));

const list = [...editions].reverse();
writeFileSync('dist/archive/index.html', page({
  title: `All dates | ${cfg.name}`, desc: cfg.tagline, path: 'archive/', root: '../',
  here: 'archive',
  body: `<div class="band"><div class="wrap intro"><div><h1>All dates</h1><p class="summary">${esc(cfg.tagline)}</p></div></div></div>
<main id="main" class="wrap archive"><ol>${list.map(e => `<li><h2><a href="../${e.date}/index.html">${long(e.date)}</a></h2><ul>${e.stories.map(s => `<li><a href="../${e.date}/index.html#${s.id}"><b>${esc(s.vendor)}</b><span>${esc(s.short ?? s.headline)}</span></a></li>`).join('') || '<li>Nothing major</li>'}</ul></li>`).join('')}</ol></main>`,
}));
writeFileSync('dist/404.html', page({ title: `No edition here | ${cfg.name}`, desc: cfg.tagline, path: '404.html', root: base + '/', body: `<main id="main" class="band"><div class="wrap intro"><div><h1>No edition at that address</h1><p class="summary">Pick a day from <a href="${base}/archive/">all dates</a>.</p></div></div></main>` }));

const item = e => `<item><title>${esc(long(e.date))}</title><link>${base}/${e.date}/</link><guid>${base}/${e.date}/</guid><pubDate>${new Date(e.date + 'T01:30Z').toUTCString()}</pubDate><description>${esc(e.summary + ' ' + e.stories.map(s => `${s.vendor}: ${s.headline}`).join('. '))}</description></item>`;
writeFileSync('dist/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${esc(cfg.name)}</title><link>${base}/</link><description>${esc(cfg.tagline)}</description><language>en</language>
${list.slice(0, 30).map(item).join('\n')}
</channel></rss>
`);
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', 'archive/', ...list.map(e => e.date + '/')].map(p => `<url><loc>${base}/${p}</loc></url>`).join('')}</urlset>
`);
console.log(`built ${editions.length} edition(s) into dist/`);
