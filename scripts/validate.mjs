// Fails the build when an edition breaks the editorial rules. No dependencies.
// Usage: node scripts/validate.mjs [editions-dir]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] ?? 'editions';
const STATUS = ['available', 'rolling-out', 'preview', 'expected', 'warning'];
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
    if (!STATUS.includes(s.status)) bad(`status must be one of ${STATUS.join(', ')}`);
    if (!isDate(s.eventDate)) bad('"eventDate" must be a real date');
    else {
      const age = (at - Date.parse(s.eventDate)) / DAY;
      if (age < 0) bad('eventDate is after the edition');
      if (age > maxAge) bad(`eventDate is ${age} days old, ${maxAge} at most`);
    }
    if (!s.sources?.length) bad('needs at least one source');
    for (const c of s.sources ?? []) {
      if (!c.title || !isHttps(c.url)) bad('every source needs a title and an https link');
      if (!['primary', 'press'].includes(c.kind)) bad('source "kind" must be primary or press');
    }
    if (s.sources && !s.sources.some(c => c.kind === 'primary')) warnings.push(`${file}: [${s.id}] has no primary source`);
    if (!s.updateOf) for (const p of past) {
      if (at - p.at > 14 * DAY) continue;
      if (p.id === s.id || similar(p.headline, s.headline ?? '') > 0.6) bad(`repeats "${p.headline}" (${p.date}); set "updateOf" if something new happened`);
    }
  }
  for (const w of e.watch ?? []) if (!isDate(w.date) || !w.text || !isHttps(w.url)) err('each "watch" item needs date, text and an https url');
  for (const s of e.stories) past.push({ id: s.id, headline: s.headline ?? '', date: e.date, at });
}

warnings.forEach(w => console.warn('warning  ' + w));
errors.forEach(x => console.error('error    ' + x));
console.log(`${files.length} edition(s), ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
