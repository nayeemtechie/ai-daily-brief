// Fails the build when an edition breaks the editorial rules. No dependencies.
// Usage: node scripts/validate.mjs [editions-dir]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] ?? 'editions';
const STATUS = ['available', 'rolling-out', 'preview', 'expected', 'warning'];
const VERDICT = ['act', 'test', 'watch', 'ignore'];
const ROLES = ['developers', 'architects', 'leaders'];
const SOURCES = ['vendor', 'researcher', 'press', 'primary']; // "primary" is the old label for the first two
const V2 = '2026-12-24'; // verdicts, role lines, companies and watch ids are required from this edition on
const DAY = 86400000;
const errors = [], warnings = [];
const words = s => s.trim().split(/\s+/).length;
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && new Date(s + 'T00:00Z').toISOString().startsWith(s);
const tokens = s => new Set(s.toLowerCase().match(/[a-z0-9.]{3,}/g) ?? []);
const similar = (a, b) => {
  const A = tokens(a), B = tokens(b);
  const both = [...A].filter(x => B.has(x)).length;
  return both / (A.size + B.size - both || 1);
};
const isHttps = u => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };

const past = [];
const files = readdirSync(DIR).filter(f => f.endsWith('.json')).sort();
if (!files.length) errors.push('no editions found');

for (const file of files) {
  const err = m => errors.push(`${file}: ${m}`);
  let e;
  try { e = JSON.parse(readFileSync(join(DIR, file), 'utf8')); } catch (x) { err(`not valid JSON (${x.message})`); continue; }
  if (!isDate(e.date) || file !== `${e.date}.json`) { err('"date" must be a real date matching the file name'); continue; }
  const at = Date.parse(e.date);
  const maxAge = e.catchUp ? 7 : 3;
  if (!e.summary || words(e.summary) > 45) err('"summary" is required, 45 words at most');
  if (!Array.isArray(e.stories) || e.stories.length > 8) { err('"stories" must be a list of 0 to 8'); continue; }
  if (!e.stories.length && !e.quiet) err('an edition with no stories must set "quiet": true');

  if (e.coverage) {
    const { read, total, missed } = e.coverage;
    if (!Number.isInteger(read) || !Number.isInteger(total) || total < 1 || read < 0 || read > total) err('"coverage" needs whole numbers, with "read" no higher than "total"');
    else if (!Array.isArray(missed) || missed.length !== total - read || missed.some(m => typeof m !== 'string' || !m.trim())) err('"coverage.missed" must name each main page that was not read');
  } else if (e.date > '2026-12-29') warnings.push(`${file}: no "coverage", so readers cannot see which main pages were read`);

  if (e.updated !== undefined) {
    if (!Array.isArray(e.updated) || !e.updated.length) err('"updated" must be a list of notes, or left out');
    else for (const u of e.updated) if (!isDate(u?.date) || u.date < e.date || typeof u.text !== 'string' || !u.text.trim() || words(u.text) > 45) err('each "updated" note needs a date on or after the edition, and text of 45 words at most');
  }

  const v2 = e.date >= V2, companies = new Map();
  const ids = new Set();
  for (const s of e.stories) {
    const bad = m => err(`[${s.id ?? '?'}] ${m}`);
    if (!/^[a-z0-9-]+$/.test(s.id ?? '')) bad('"id" must be lowercase words joined by hyphens');
    if (ids.has(s.id)) bad('duplicate id in this edition');
    ids.add(s.id);
    for (const k of ['vendor', 'headline', 'brief', 'why', 'who']) if (!s[k]?.trim()) bad(`"${k}" is missing`);
    if (s.headline?.length > 95) bad('headline is over 95 characters');
    if (s.brief && words(s.brief) > 60) bad(`brief is ${words(s.brief)} words, 60 at most`);
    if (s.why && words(s.why) > 45) bad(`why is ${words(s.why)} words, 45 at most`);
    if (v2) {
      if (!VERDICT.includes(s.verdict)) bad(`verdict must be one of ${VERDICT.join(', ')}`);
      if (!s.action?.trim()) bad('"action" is missing: say what to do, or why nothing is needed');
      const roles = Object.keys(s.roles ?? {});
      if (!roles.length) bad(`"roles" needs a line for at least one of ${ROLES.join(', ')}`);
      if (!s.company?.trim()) bad('"company" is missing');
      else {
        const c = s.company.trim().toLowerCase();
        if (companies.has(c) && !s.exception?.trim()) bad(`second story from ${s.company}; one a day unless "exception" gives the reason`);
        companies.set(c, true);
      }
    }
    if (s.action && words(s.action) > 25) bad(`action is ${words(s.action)} words, 25 at most`);
    for (const [r, t] of Object.entries(s.roles ?? {})) {
      if (!ROLES.includes(r)) bad(`unknown role "${r}"`);
      if (typeof t !== 'string' || !t.trim() || words(t) > 30) bad(`the line for ${r} must be 1 to 30 words`);
    }
    if (s.breaking && (!s.breaking.text || words(s.breaking.text) > 25 || (s.breaking.url && !isHttps(s.breaking.url)))) bad('"breaking" needs text of 25 words at most, and any url must be https');
    if (!STATUS.includes(s.status)) bad(`status must be one of ${STATUS.join(', ')}`);
    if (!isDate(s.eventDate)) bad('"eventDate" must be a real date');
    else {
      const age = (at - Date.parse(s.eventDate)) / DAY;
      if (age < 0) bad('eventDate is after the edition');
      const limit = s.status === 'warning' ? 7 : maxAge; // security warnings stay useful for longer
      if (age > limit) bad(`eventDate is ${age} days old, ${limit} at most`);
    }
    if (!s.sources?.length) bad('needs at least one source');
    for (const c of s.sources ?? []) {
      if (!c.title || !isHttps(c.url)) bad('every source needs a title and an https link');
      if (!SOURCES.includes(c.kind)) bad('source "kind" must be vendor, researcher or press');
      else if (c.kind === 'primary' && e.date > '2026-12-29') warnings.push(`${file}: [${s.id}] uses the old source label "primary"; use vendor or researcher`);
    }
    if (s.sources && !s.sources.some(c => c.kind === 'primary' || c.kind === 'vendor')) warnings.push(`${file}: [${s.id}] has no vendor source`);
    const hosts = new Set((s.sources ?? []).filter(c => isHttps(c.url)).map(c => new URL(c.url).hostname));
    if (e.date >= '2026-12-25' && s.verdict === 'act' && !s.sources?.some(c => c.kind === 'primary' || c.kind === 'vendor') && hosts.size < 2) bad('an "act" verdict needs the vendor\'s own page or two independent sources');
    if (!s.updateOf) for (const p of past) {
      if (at - p.at > 14 * DAY) continue;
      if (p.id === s.id || similar(p.headline, s.headline ?? '') > 0.6) bad(`repeats "${p.headline}" (${p.date}); set "updateOf" if something new happened`);
    }
  }
  const watchIds = new Set();
  for (const w of e.watch ?? []) {
    if (w.checked !== undefined && !isDate(w.checked)) err(`watch item "${w.id}": "checked" must be a real date`);
    if (!isDate(w.date) || !w.text || !isHttps(w.url)) err('each "watch" item needs date, text and an https url');
    if (v2) {
      if (!/^[a-z0-9-]+$/.test(w.id ?? '') || !w.vendor) err('each "watch" item needs an id and a vendor');
      if (watchIds.has(w.id)) err(`duplicate watch id "${w.id}"`);
      watchIds.add(w.id);
      if (w.date < e.date) err(`watch item "${w.id}" has already passed`);
    }
  }
  for (const s of e.stories) past.push({ id: s.id, headline: s.headline ?? '', date: e.date, at });
}

warnings.forEach(w => console.warn('warning  ' + w));
errors.forEach(x => console.error('error    ' + x));
console.log(`${files.length} edition(s), ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
