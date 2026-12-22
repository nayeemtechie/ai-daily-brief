// Photographs the pages in .share/ into dist/share/*.png with an installed Chrome. No dependencies (Node 22+).
// Finished images are kept in .share-cache/, so only new or changed ones are drawn.
// Any failure falls back to src/share-default.png: a share image must never stop an edition from publishing.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CACHE = '.share-cache', OUT = 'dist/share';
mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });
const names = readdirSync('.share').filter(f => f.endsWith('.html')).map(f => f.slice(0, -5));
for (const f of readdirSync(CACHE)) if (!names.includes(f.replace(/\.png$/, ''))) rmSync(join(CACHE, f));
const todo = names.filter(n => !existsSync(join(CACHE, n + '.png')));

const limit = (p, ms, what) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(what + ' timed out')), ms); })]).finally(() => clearTimeout(t));
};

async function draw(list) {
  const bin = process.env.CHROME ?? ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  if (!bin) throw new Error('Chrome not found; set CHROME to its path');
  const profile = mkdtempSync(join(tmpdir(), 'share-'));
  const chrome = spawn(bin, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const address = await limit(new Promise((yes, no) => {
      let log = '';
      chrome.on('error', no);
      chrome.on('exit', c => no(new Error('Chrome exited with ' + c)));
      chrome.stderr.on('data', d => { log += d; const m = log.match(/ws:\/\/\S+/); if (m) yes(m[0]); });
    }), 30000, 'Chrome start');
    const ws = new WebSocket(address);
    await limit(new Promise((yes, no) => { ws.onopen = yes; ws.onerror = () => no(new Error('cannot connect to Chrome')); }), 10000, 'Connection');
    let id = 0;
    const waiting = new Map();
    ws.onmessage = m => {
      const r = JSON.parse(m.data), w = waiting.get(r.id);
      if (!w) return;
      waiting.delete(r.id);
      r.error ? w.no(new Error(r.error.message)) : w.yes(r.result);
    };
    const send = (method, params = {}, sessionId) => limit(new Promise((yes, no) => {
      waiting.set(++id, { yes, no });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    }), 20000, method);

    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false }, sessionId);
    for (const n of list) {
      const url = pathToFileURL(resolve('.share', n + '.html')).href;
      await send('Page.navigate', { url }, sessionId);
      // Wait for this page, then its fonts. Report text that does not fit.
      const { result } = await send('Runtime.evaluate', {
        awaitPromise: true, returnByValue: true,
        expression: `(async()=>{while(document.readyState!=='complete')await new Promise(r=>setTimeout(r,20));await document.fonts.ready;return {here:location.href,over:document.body.scrollHeight>630||document.body.scrollWidth>1200}})()`,
      }, sessionId);
      if (result.value?.here !== url) throw new Error(n + ' did not load');
      if (result.value.over) console.warn(`warning  share image ${n}: text does not fit`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
      writeFileSync(join(CACHE, n + '.png'), Buffer.from(data, 'base64'));
    }
    ws.close();
  } finally {
    chrome.removeAllListeners('exit');
    const gone = new Promise(r => chrome.once('exit', r));
    chrome.kill();
    await Promise.race([gone, new Promise(r => setTimeout(r, 3000))]);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
}

if (todo.length) try { await draw(todo); } catch (e) { console.warn(`warning  share images: ${e.message}; using the default image`); }
let fallback = 0;
for (const n of names) {
  const made = join(CACHE, n + '.png'), ok = existsSync(made);
  if (!ok) fallback++;
  copyFileSync(ok ? made : 'src/share-default.png', join(OUT, n + '.png'));
}
console.log(`share images: ${names.length} total, ${todo.length - fallback} drawn, ${fallback} using the default`);
process.exit(0);
