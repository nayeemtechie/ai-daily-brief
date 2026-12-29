// Turns editions/*.json into a static site in dist/. No dependencies.
// All internal links are relative, so the site works at any address or sub-path.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { card } from './card.mjs';

// Changes whenever the files change, so browsers never pair a new page with an old stylesheet or icon.
const stamp = f => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 8);
const cssV = stamp('src/style.css'), iconV = stamp('src/icon.svg');
const cfg = JSON.parse(readFileSync('site.config.json', 'utf8'));
const fullName = `${cfg.name} ${cfg.byline}`;
const base = cfg.url.replace(/\/$/, '');
const editions = readdirSync('editions').filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(readFileSync('editions/' + f, 'utf8')));
const byDate = new Map(editions.map(e => [e.date, e]));
const newest = editions.at(-1);

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d, o) => new Date(d + 'T00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const long = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const short = d => fmt(d, { day: 'numeric', month: 'short' });
const VERDICT = { act: 'Act now', test: 'Test', watch: 'Watch', ignore: 'Ignore' };
const ROLES = { developers: 'Developers', architects: 'Architects', leaders: 'Leaders' };
const today = new Date().toLocaleDateString('en-CA', { timeZone: cfg.timeZone });
// Pages for each company and verdict. Editions before 24 December name no company, and "watch" items never do.
const companyOf = { Claude: 'Anthropic', ChatGPT: 'OpenAI', OpenAI: 'OpenAI', Gemini: 'Google', Grok: 'xAI', Qwen: 'Alibaba', Mistral: 'Mistral AI' };
for (const e of editions) for (const s of e.stories) if (s.company) companyOf[s.vendor] = s.company.trim();
const owner = x => x.company?.trim() || companyOf[x.vendor] || x.vendor;
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// "primary" is what editions used before sources were labelled by who wrote them.
const SOURCE = { vendor: 'Vendor', researcher: 'Researcher', press: 'Press', primary: 'Primary' };
const STATUS = { available: 'Available now', 'rolling-out': 'Rolling out', preview: 'Preview', expected: 'Expected, not out yet', warning: 'Security warning' };

// Share images are written as HTML here and turned into PNGs by scripts/share.mjs.
// The name carries a hash of the content, so a corrected edition gets a fresh image on social sites.
rmSync('.share', { recursive: true, force: true });
mkdirSync('.share');
function shareImage(slug, date, headline, foot) {
  const { html, hash } = card({ esc, name: cfg.name, byline: cfg.byline, date, headline, foot });
  writeFileSync(`.share/${slug}-${hash}.html`, html);
  return { file: `${slug}-${hash}.png`, alt: [fullName, date, headline].filter(Boolean).join('. ') };
}
const siteImage = shareImage('site', '', 'What changed in AI today, and whether it matters to you', 'Claude, ChatGPT, Gemini, Grok and more');
const images = new Map(editions.map(e => {
  const [lead, ...rest] = e.stories, others = [...new Set(rest.map(s => s.vendor))].filter(v => v !== lead?.vendor).slice(0, 6);
  return [e.date, shareImage(e.date, fmt(e.date, { day: 'numeric', month: 'long', year: 'numeric' }),
    lead?.headline ?? 'A quiet day: nothing major to report',
    others.length ? `<b>Also in this edition:</b> ${others.map(esc).join(', ')}` : 'What changed, who gets it, why it matters')];
}));

// Every story has its own page at <date>/<id>/, so its id is part of a public address.
const storyPath = (date, s) => `${date}/${s.id}`;
const storyImages = new Map(editions.flatMap(e => e.stories.map(s => [storyPath(e.date, s), shareImage(`${e.date}-${s.id}`, fmt(e.date, { day: 'numeric', month: 'long', year: 'numeric' }), s.headline,
  s.verdict ? `<b>${VERDICT[s.verdict]}:</b> ${esc(s.action)}` : `<b>${esc(s.vendor)}:</b> ${STATUS[s.status]}`)])));

const page = ({ title, desc, path, root, body, here, image = siteImage, head = '' }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="author" content="${esc(cfg.author.name)}">
<link rel="canonical" href="${base}/${path}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(fullName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${base}/${path}">
<meta property="og:image" content="${base}/share/${image.file}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(image.alt)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="alternate" type="application/rss+xml" title="${esc(fullName)}" href="${root}feed.xml">
<link rel="icon" href="${root}assets/icon.svg?v=${iconV}" type="image/svg+xml">
<link rel="stylesheet" href="${root}assets/style.css?v=${cssV}">
${head}</head>
<body>
<a class="skip" href="#main">Skip to the news</a>
<header class="top">
<div class="wrap">
<a class="name" href="${root}index.html"><img src="${root}assets/icon.svg?v=${iconV}" alt="" width="28" height="28"><span>${esc(cfg.name)} <small>${esc(cfg.byline)}</small></span></a>
<nav aria-label="Site"><a href="${root}index.html"${here === 'latest' ? ' aria-current="page"' : ''}>Latest</a><a href="${root}archive/index.html"${here === 'archive' ? ' aria-current="page"' : ''}>All dates</a><a href="${root}deadlines/index.html"${here === 'deadlines' ? ' aria-current="page"' : ''}>Deadlines</a><a class="extra" href="${root}about/index.html"${here === 'about' ? ' aria-current="page"' : ''}>About</a></nav>
</div>
</header>
${body}
<footer class="foot">
<div class="wrap"><p>Agentic News by Claude, an AI model made by Anthropic.${cfg.goatcounter ? ' Visits are counted without cookies.' : ''}</p>
<p class="by"><span>Developed by <a href="${esc(cfg.author.linkedin)}" target="_blank" rel="author me noopener">${esc(cfg.author.name)}</a></span> <a href="${root}about/index.html">About and corrections</a> <a href="${root}feed.xml">RSS feed</a></p></div>
</footer>
${cfg.goatcounter ? `<script data-goatcounter="https://${esc(cfg.goatcounter)}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>` : ''}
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

// From 29 December 2026 readers are told when a story rests on nobody from the vendor.
const noVendor = (s, date) => date >= '2026-12-29' && !s.sources.some(c => c.kind === 'vendor' || c.kind === 'primary');

// On its own page the headline is the page title; in an edition it links to that page.
function story(s, i, root, date, solo = false) {
  return `<article class="story${i ? '' : ' lead'}" id="${s.id}">
<p class="meta"><b><a href="${root}company/${slug(owner(s))}/index.html">${esc(s.vendor)}</a></b><span class="status ${s.status}">${STATUS[s.status]}</span>${s.breaking ? '<span class="status breaking">Breaking change</span>' : ''}<time datetime="${s.eventDate}">${short(s.eventDate)}</time></p>
${solo ? `<h1>${esc(s.headline)}</h1>` : `<h2><a href="${root}${storyPath(date, s)}/index.html">${esc(s.headline)}</a></h2>`}
<p class="brief">${esc(s.brief)}</p>
${s.verdict ? `<p class="verdict ${s.verdict}"><b><a href="${root}verdict/${s.verdict}/index.html">${VERDICT[s.verdict]}</a></b><span>${esc(s.action)}</span></p>` : ''}
<dl class="facts2"><div><dt>Why it matters</dt><dd>${esc(s.why)}</dd></div><div><dt>${s.status === 'warning' ? 'Who is affected' : 'Who gets it'}</dt><dd>${esc(s.who)}</dd></div></dl>
${s.breaking ? `<p class="breaks"><b>What breaks:</b> ${esc(s.breaking.text)}${s.breaking.url ? ` <a href="${esc(s.breaking.url)}" target="_blank" rel="noopener">Migration guide</a>` : ''}</p>` : ''}
${s.roles ? `<dl class="roles">${Object.keys(ROLES).filter(r => s.roles[r]).map(r => `<div><dt>${ROLES[r]}</dt><dd>${esc(s.roles[r])}</dd></div>`).join('')}</dl>` : ''}
<div class="sources"><h3>Sources</h3><ul>${s.sources.map(c => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.title)}</a>${` <span>${SOURCE[c.kind]}</span>`}</li>`).join('')}</ul></div>
${noVendor(s, date) ? `<p class="novendor">No page from ${esc(owner(s))} is cited for this story.</p>` : ''}
</article>`;
}

const minutes = e => Math.max(1, Math.round([e.summary, ...e.stories.flatMap(s => [s.headline, s.brief, s.why, s.who, s.action, s.breaking?.text, ...Object.values(s.roles ?? {})].filter(Boolean))].join(' ').split(/\s+/).length / 220));

const coverage = ({ read, total, missed }) => read === total ? `All ${total} main release pages read`
  : `${read} of ${total} main release pages read. Not read: ${esc(missed.join(', '))}. There may be news from these that is not here.`;

function edition(e, root) {
  const i = editions.indexOf(e), prev = editions[i - 1], next = editions[i + 1];
  return `<div class="band">
<div class="wrap intro">
<div>
<h1>${fmt(e.date, { weekday: 'long' })}, <span>${fmt(e.date, { day: 'numeric', month: 'long', year: 'numeric' })}</span></h1>
<p class="summary">${esc(e.summary)}</p>
<p class="facts">${e.stories.length ? `${e.stories.length} ${e.stories.length === 1 ? 'story' : 'stories'}, ${minutes(e)} minute read` : 'Nothing major today'}</p>
${(e.updated ?? []).map(u => `<p class="updated"><b>Updated ${fmt(u.date, { day: 'numeric', month: 'long' })}:</b> ${esc(u.text)}</p>`).join('')}
${e.coverage ? `<p class="coverage">${coverage(e.coverage)}</p>` : ''}
${prev || next ? `<nav class="turn" aria-label="Other dates">${prev ? `<a rel="prev" href="${root}${prev.date}/index.html">Previous: ${short(prev.date)}</a>` : ''}${next ? `<a rel="next" href="${root}${next.date}/index.html">Next: ${short(next.date)}</a>` : ''}</nav>` : ''}
</div>
${e.stories.length > 1 ? `<nav class="glance" aria-label="Stories in this edition"><ul>${e.stories.map(s => `<li><a href="#${s.id}"><b>${esc(s.vendor)}</b><span>${esc(s.short ?? s.headline)}${s.verdict ? ` <em>${VERDICT[s.verdict]}</em>` : ''}</span></a></li>`).join('')}</ul></nav>` : ''}
</div>
</div>
<div class="wrap layout">
<main id="main">
${e.stories.map((s, n) => story(s, n, root, e.date)).join('\n') || '<p class="quiet">No release or change met the bar for this edition.</p>'}
</main>
<aside class="rail">
${e.watch?.length ? `<section class="watch"><h2>Dates to watch</h2><ul>${e.watch.map(w => `<li><time datetime="${w.date}">${fmt(w.date, { day: 'numeric', month: 'long', year: 'numeric' })}</time><p>${esc(w.text)} <a href="${esc(w.url)}" target="_blank" rel="noopener">Source</a></p></li>`).join('')}</ul><p class="more"><a href="${root}deadlines/index.html">See all deadlines</a></p></section>` : ''}
<section><h2>Browse by date</h2>${month(e.date.slice(0, 7), e.date, root)}<p><a href="${root}archive/index.html">See all dates</a></p></section>
</aside>
</div>`;
}

const clip = (t, n) => t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '').replace(/[.,;:]$/, '') + '…';
const told = editions.flatMap(e => e.stories.map(s => ({ s, date: e.date })));

function storyPage(e, s) {
  const root = '../../', path = storyPath(e.date, s) + '/', image = storyImages.get(storyPath(e.date, s));
  const link = x => `<a href="${root}${storyPath(x.date, x.s)}/index.html">${esc(x.s.headline)}</a> (${short(x.date)})`;
  const before = s.updateOf && told.filter(x => x.s.id === s.updateOf && x.date < e.date).at(-1);
  const after = told.filter(x => x.s.updateOf === s.id && x.date > e.date).at(-1);
  const others = e.stories.filter(x => x !== s), last = e.updated?.map(u => u.date).sort().at(-1);
  const dates = (newest.watch ?? []).filter(w => owner(w) === owner(s) && w.date >= today);
  const publisher = { '@type': 'Organization', name: fullName, url: base + '/' };
  const data = { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: s.headline, description: s.brief, datePublished: e.date, dateModified: last ?? e.date,
    mainEntityOfPage: `${base}/${path}`, image: `${base}/share/${image.file}`, author: { ...publisher, url: base + '/about/' }, publisher, citation: s.sources.map(c => c.url) };
  return page({
    title: `${s.headline} | ${fullName}`, desc: clip(s.brief, 200), path, root, image,
    head: `<meta property="article:published_time" content="${e.date}">\n<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n`,
    body: `<div class="wrap layout">
<main id="main">
<p class="crumb"><a href="../index.html">Edition of ${fmt(e.date, { day: 'numeric', month: 'long', year: 'numeric' })}</a>${last ? ` <span>Updated ${short(last)}</span>` : ''}</p>
${after ? `<p class="chain"><b>There is newer news:</b> ${link(after)}</p>` : ''}
${story(s, 0, root, e.date, true)}
${before ? `<p class="chain"><b>Earlier:</b> ${link(before)}</p>` : ''}
</main>
<aside class="rail">
${others.length ? `<section class="also"><h2>Also in this edition</h2><ul>${others.map(x => `<li><b>${esc(x.vendor)}</b> <a href="${root}${storyPath(e.date, x)}/index.html">${esc(x.short ?? x.headline)}</a></li>`).join('')}</ul></section>` : ''}
${dates.length ? `<section class="watch"><h2>${esc(owner(s))} dates to watch</h2><ul>${dates.slice(0, 5).map(w => `<li><time datetime="${w.date}">${fmt(w.date, { day: 'numeric', month: 'long', year: 'numeric' })}</time><p>${esc(w.text)} <a href="${esc(w.url)}" target="_blank" rel="noopener">Source</a></p></li>`).join('')}</ul></section>` : ''}
<section><h2>More news</h2><ul class="also"><li><a href="${root}company/${slug(owner(s))}/index.html">All ${esc(owner(s))} stories</a></li><li><a href="${root}index.html">Latest edition</a></li><li><a href="${root}deadlines/index.html">All deadlines</a></li></ul></section>
</aside>
</div>`,
  });
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/assets', { recursive: true });
mkdirSync('dist/archive');
mkdirSync('dist/deadlines');
cpSync('src/fonts', 'dist/assets/fonts', { recursive: true });
cpSync('src/style.css', 'dist/assets/style.css');
cpSync('src/icon.svg', 'dist/assets/icon.svg');
writeFileSync('dist/.nojekyll', '');

for (const e of editions) {
  mkdirSync('dist/' + e.date);
  writeFileSync(`dist/${e.date}/index.html`, page({ title: `${long(e.date)} | ${fullName}`, desc: e.summary, path: e.date + '/', root: '../', body: edition(e, '../'), image: images.get(e.date) }));
  for (const s of e.stories) {
    mkdirSync('dist/' + storyPath(e.date, s));
    writeFileSync(`dist/${storyPath(e.date, s)}/index.html`, storyPage(e, s));
  }
}
writeFileSync('dist/index.html', page({ title: `${fullName}: ${long(newest.date)}`, desc: newest.summary, path: '', root: '', here: 'latest', body: edition(newest, ''), image: images.get(newest.date) }));

const list = [...editions].reverse();
const all = list.flatMap(e => e.stories.map(s => ({ ...s, date: e.date })));
const companies = [...new Set(all.map(owner))].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
const verdicts = Object.keys(VERDICT).filter(v => all.some(s => s.verdict === v));
const count = n => `${n} ${n === 1 ? 'story' : 'stories'}`;
const browse = (root, here) => {
  const link = (path, name, n) => `<li><a href="${root}${path}/index.html"${path === here ? ' aria-current="page"' : ''}>${esc(name)} <span>${n}</span></a></li>`;
  return `<nav class="browse" aria-label="Browse by verdict or company"><h2>By verdict</h2><ul>${verdicts.map(v => link('verdict/' + v, VERDICT[v], all.filter(s => s.verdict === v).length)).join('')}</ul>
<h2>By company</h2><ul>${companies.map(c => link('company/' + slug(c), c, all.filter(s => owner(s) === c).length)).join('')}</ul></nav>`;
};
writeFileSync('dist/archive/index.html', page({
  title: `All dates | ${fullName}`, desc: cfg.tagline, path: 'archive/', root: '../',
  here: 'archive',
  body: `<div class="band"><div class="wrap intro"><div><h1>All dates</h1><p class="summary">${esc(cfg.tagline)}</p></div></div></div>
<main id="main" class="wrap archive">${browse('../')}<ol>${list.map(e => `<li><h2><a href="../${e.date}/index.html">${long(e.date)}</a></h2><ul>${e.stories.map(s => `<li><a href="../${storyPath(e.date, s)}/index.html"><b>${esc(s.vendor)}</b><span>${esc(s.short ?? s.headline)}</span></a></li>`).join('') || '<li>Nothing major</li>'}</ul></li>`).join('')}</ol></main>`,
}));
// Every "Dates to watch" item from every edition. The newest wording and date win.
const dates = new Map();
// "first" is the edition that listed it first. "checked" is the last day its source was read, and only holds while the date is unchanged.
for (const e of editions) for (const w of e.watch ?? []) {
  const key = w.id ?? `${w.date} ${w.url}`, old = dates.get(key);
  dates.set(key, { ...w, checked: w.checked ?? (old?.date === w.date ? old.checked : undefined), first: old?.first ?? e.date, seen: e.date });
}
const checked = w => w.checked ? `Source last checked ${short(w.checked)}` : `First listed ${short(w.first)}, no later check recorded`;
// Early editions had no ids: drop those entries once a later edition carries the same item with one.
const withId = new Set([...dates.values()].filter(w => w.id).map(w => `${w.date} ${w.url}`));
const due = [...dates.values()].filter(w => w.id || !withId.has(`${w.date} ${w.url}`)).sort((a, b) => a.date.localeCompare(b.date));
const coming = due.filter(w => w.date >= today), passed = due.filter(w => w.date < today).reverse().slice(0, 40);
const deadline = (w, root = '../') => `<li><time datetime="${w.date}">${fmt(w.date, { day: 'numeric', month: 'short', year: 'numeric' })}</time><div>${w.vendor ? `<b>${esc(w.vendor)}</b> ` : ''}${esc(w.text)}<p><a href="${esc(w.url)}" target="_blank" rel="noopener">Source</a> <a href="${root}${w.seen}/index.html">Edition of ${short(w.seen)}</a> <span>${checked(w)}</span></p></div></li>`;
const feed = base.replace(/^https?:/, 'webcal:') + '/deadlines.ics';
writeFileSync('dist/deadlines/index.html', page({
  title: `AI deadlines: shutdowns, price changes and cut-off dates | ${fullName}`, desc: 'Upcoming AI model shutdowns, price changes and support cut-off dates, collected from every edition.', path: 'deadlines/', root: '../',
  here: 'deadlines',
  body: `<div class="band"><div class="wrap intro"><div><h1>Deadlines</h1><p class="summary">Shutdowns, price changes and support cut-offs collected from every edition, soonest first. Check the source before you plan around a date.</p><p class="turn"><a href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed)}">Add to Google Calendar</a><a href="${feed}">Add to Apple or Outlook</a><a href="../deadlines.ics">Calendar file</a></p></div></div></div>
<main id="main" class="wrap deadlines"><h2>Coming up</h2>${coming.length ? `<ol>${coming.map(w => deadline(w)).join('')}</ol>` : '<p>No upcoming dates right now.</p>'}${passed.length ? `<h2>Passed</h2><ol class="past">${passed.map(w => deadline(w)).join('')}</ol>` : ''}</main>`,
}));

// The same dates as an iCalendar feed. The uid comes from the watch id, so a moved date updates the event instead of adding one.
const ics = s => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
const fold = line => { // 75 bytes at most per line, never splitting a character
  const out = ['']; let size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) { out.push(' '); size = 1; }
    out[out.length - 1] += ch; size += n;
  }
  return out.join('\r\n');
};
const compact = d => d.replace(/-/g, '');
const dayAfter = d => new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10);
const eventTitle = w => { // the first sentence, with the vendor in front unless it is already named
  const first = w.text.split(/(?<=[.!?])\s+(?=[A-Z])/)[0].replace(/\.$/, '');
  return first.includes(w.vendor) ? first : `${w.vendor}: ${first}`;
};
const event = w => ['BEGIN:VEVENT', `UID:${w.id}@${new URL(base).hostname}`, `DTSTAMP:${compact(w.seen)}T000000Z`, `DTSTART;VALUE=DATE:${compact(w.date)}`, `DTEND;VALUE=DATE:${compact(dayAfter(w.date))}`,
  `SUMMARY:${ics(eventTitle(w))}`, `DESCRIPTION:${ics(`${w.text}\n\nSource: ${w.url}\n${checked(w)}.\nCheck the source before you plan around this date.`)}`, `URL:${w.url}`, 'TRANSP:TRANSPARENT', 'END:VEVENT'];
writeFileSync('dist/deadlines.ics', ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${ics(fullName)}//Deadlines//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${ics(cfg.name)} deadlines`, 'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H',
  ...due.filter(w => w.id).flatMap(event), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n');

function topic(path, name, desc, stories, dates = []) {
  mkdirSync('dist/' + path, { recursive: true });
  writeFileSync(`dist/${path}/index.html`, page({
    title: `${name} | ${fullName}`, desc, path: path + '/', root: '../../',
    body: `<div class="band"><div class="wrap intro"><div><h1>${esc(name)}</h1><p class="summary">${esc(desc)}</p><p class="facts">${count(stories.length)}</p></div></div></div>
<main id="main" class="wrap deadlines topic">${dates.length ? `<h2>Coming up</h2><ol>${dates.map(w => deadline(w, '../../')).join('')}</ol>` : ''}<h2>Stories</h2><ol>${stories.map(s => `<li><time datetime="${s.date}">${fmt(s.date, { day: 'numeric', month: 'short', year: 'numeric' })}</time><div><b>${esc(s.vendor)}${s.verdict ? `: ${VERDICT[s.verdict]}` : ''}</b> <a href="../../${storyPath(s.date, s)}/index.html">${esc(s.headline)}</a></div></li>`).join('')}</ol>${browse('../../', path)}</main>`,
  }));
}
for (const c of companies) topic('company/' + slug(c), `${c}: AI news and deadlines`, `Every ${c} story covered in ${cfg.name}, newest first, with a verdict on what to do.`, all.filter(s => owner(s) === c), coming.filter(w => owner(w) === c));
const MEANING = { act: 'Something breaks, expires or is unsafe unless you do something.', test: 'Worth trying now, because it could change cost, quality or design.', watch: 'Matters later, or cannot be used yet.', ignore: 'Widely discussed, but most teams need no change.' };
for (const v of verdicts) topic('verdict/' + v, `Verdict: ${VERDICT[v]}`, MEANING[v], all.filter(s => s.verdict === v));

mkdirSync('dist/about');
const history = 'https://github.com/nayeemtechie/ai-daily-brief/commits/main/editions';
const updates = list.flatMap(e => (e.updated ?? []).map(u => ({ ...u, edition: e.date }))).sort((a, b) => b.date.localeCompare(a.date));
writeFileSync('dist/about/index.html', page({
  title: `About ${fullName}`, desc: 'How stories are chosen, what the verdicts mean, who writes the editions, and how corrections are made.', path: 'about/', root: '../', here: 'about',
  body: `<div class="band"><div class="wrap intro"><div><h1>About</h1><p class="summary">${esc(cfg.name)} is a daily page of AI news for developers, architects and technology leaders. Each story says what changed and what to do about it.</p></div></div></div>
<main id="main" class="wrap prose">
<h2>Who writes it</h2>
<p>Claude, an AI model made by Anthropic, finds the stories, writes them and publishes each edition automatically. No person reviews an edition before it goes live. ${esc(cfg.author.name)} built the site, sets its rules and is responsible for it.</p>
<p>AI can make mistakes. Open the linked source before you act on a story or plan around a date.</p>
<h2>Conflict of interest</h2>
<p>Anthropic is one of the companies covered here. The rules tell Claude to score its maker's news like anyone else's, and to be especially strict with it. You can check the balance on the <a href="../company/anthropic/index.html">Anthropic page</a>.</p>
<h2>How stories are chosen</h2>
<p>Each candidate is scored on four points: how many people it affects, whether it can be used now, how new it is, and whether it changes what you should do. An edition has six stories at most, normally one per company. Security warnings that need action always qualify. Funding, hiring, opinion and minor fixes are left out, so some days are quiet.</p>
<h2>What the verdicts mean</h2>
<p>Verdicts are written for a team that already uses the product.</p>
<dl>${Object.keys(VERDICT).map(v => `<div><dt>${VERDICT[v]}</dt><dd>${MEANING[v]}</dd></div>`).join('')}</dl>
<h2>What the source labels mean</h2>
<dl><div><dt>Vendor</dt><dd>The company or project the story is about.</dd></div><div><dt>Researcher</dt><dd>Someone reporting their own findings, such as a security firm, or a public body.</dd></div><div><dt>Press</dt><dd>News coverage and commentary.</dd></div><div><dt>Primary</dt><dd>Used in editions before 29 December 2026 for vendors and researchers alike.</dd></div></dl>
<h2>Corrections</h2>
<p>When an edition changes after it is published, a dated note at the top says what changed. Every version is kept in the <a href="${history}" target="_blank" rel="noopener">public history</a>. To report a mistake, message <a href="${esc(cfg.author.linkedin)}" target="_blank" rel="noopener">${esc(cfg.author.name)} on LinkedIn</a>.</p>
${updates.length ? `<ul class="log">${updates.map(u => `<li><time datetime="${u.date}">${fmt(u.date, { day: 'numeric', month: 'long', year: 'numeric' })}</time> <a href="../${u.edition}/index.html">Edition of ${short(u.edition)}</a>: ${esc(u.text)}</li>`).join('')}</ul>` : ''}
<h2>Privacy</h2>
<p>${cfg.goatcounter ? 'Visits are counted with GoatCounter, without cookies.' : 'Visits are not counted.'}</p>
</main>`,
}));

writeFileSync('dist/404.html', page({ title: `No edition here | ${fullName}`, desc: cfg.tagline, path: '404.html', root: base + '/', body: `<main id="main" class="band"><div class="wrap intro"><div><h1>No edition at that address</h1><p class="summary">Pick a day from <a href="${base}/archive/">all dates</a>.</p></div></div></main>` }));

const item = e => `<item><title>${esc(long(e.date))}</title><link>${base}/${e.date}/</link><guid>${base}/${e.date}/</guid><pubDate>${new Date(e.date + 'T01:30Z').toUTCString()}</pubDate><description>${esc(e.summary + ' ' + e.stories.map(s => `${s.vendor}: ${s.headline}`).join('. '))}</description></item>`;
writeFileSync('dist/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${esc(fullName)}</title><link>${base}/</link><description>${esc(cfg.tagline)}</description><language>en</language>
${list.slice(0, 30).map(item).join('\n')}
</channel></rss>
`);
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', 'archive/', 'deadlines/', 'about/', ...verdicts.map(v => `verdict/${v}/`), ...companies.map(c => `company/${slug(c)}/`), ...list.flatMap(e => {
  const mod = e.updated?.map(u => u.date).sort().at(-1) ?? e.date;
  return [[e.date + '/', mod], ...e.stories.map(s => [storyPath(e.date, s) + '/', mod])];
})].map(x => [].concat(x)).map(([p, mod]) => `<url><loc>${base}/${p}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}</url>`).join('')}</urlset>
`);
console.log(`built ${editions.length} edition(s) and ${told.length} story page(s) into dist/`);
