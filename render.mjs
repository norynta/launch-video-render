// render(url, outDir, own?) -> { words, files }. Files: wide.mp4, tall.mp4, wide-preview.mp4, tall-preview.mp4, poster.jpg
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { allowed } from './safe.mjs';
import { merge, pick } from './text.mjs';

const FPS = 30, here = import.meta.dirname, sleep = ms => new Promise(r => setTimeout(r, ms));
export class SiteError extends Error {}
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a], { stdio: ['ignore', 'ignore', 'inherit'] });
const FORMATS = { wide: { w: 1920, h: 1080, view: { width: 1280, height: 720 } }, tall: { w: 1080, h: 1920, view: { width: 390, height: 600 }, mobile: true } };

async function look(browser, url, f) {
  const ctx = await browser.newContext({ viewport: f.view, deviceScaleFactor: f.mobile ? 2.4 : 1.5, isMobile: !!f.mobile, hasTouch: !!f.mobile, reducedMotion: 'reduce', locale: 'en-US', serviceWorkers: 'block', acceptDownloads: false });
  const seen = new Map();
  await ctx.route('**/*', async r => {
    const u = r.request().url(); let k; try { k = new URL(u); } catch { return r.abort(); }
    if (k.protocol === 'data:' || k.protocol === 'blob:') return r.continue();
    if (!seen.has(k.host)) seen.set(k.host, allowed(u));
    return await seen.get(k.host) ? r.continue() : r.abort();
  });
  const page = await ctx.newPage();
  page.on('dialog', d => d.dismiss().catch(() => {}));
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => { throw new SiteError('The website did not open.'); });
  if (!res || res.status() >= 400) throw new SiteError(`The website answered with error ${res?.status() ?? 'unknown'}.`);
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  // Scroll once so pictures that load late are there, then hide cookie notices and chat bubbles.
  await page.evaluate(async () => { for (let y = 0; y < Math.min(document.body.scrollHeight, 9000); y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } scrollTo(0, 0); });
  await sleep(600);
  await page.evaluate(() => {
    for (const n of document.querySelectorAll('body *')) {
      const s = getComputedStyle(n); if (s.position !== 'fixed' && s.position !== 'sticky') continue;
      const r = n.getBoundingClientRect(), t = (n.id + ' ' + n.className + ' ' + (n.innerText || '').slice(0, 300)).toLowerCase();
      if (/cookie|consent|gdpr|intercom|crisp|chat|widget/.test(t) || (r.top > innerHeight / 2 && r.height < innerHeight)) n.style.setProperty('display', 'none', 'important');
    }
  });
  const facts = await page.evaluate(() => {
    const meta = q => document.querySelector(q)?.content || '';
    const shown = n => { const r = n.getBoundingClientRect(); return r.width > 40 && r.height > 8 && getComputedStyle(n).visibility !== 'hidden'; };
    const h1 = [...document.querySelectorAll('h1')].find(shown);
    const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
    let color = null, best = 0;
    for (const b of document.querySelectorAll('a,button')) {
      const c = rgb(getComputedStyle(b).backgroundColor), r = b.getBoundingClientRect(); if (c.length < 3 || c[3] === 0 || !shown(b)) continue;
      const sat = Math.max(...c.slice(0, 3)) - Math.min(...c.slice(0, 3)); if (sat > 60 && sat * Math.min(r.width * r.height, 20000) > best) { best = sat * Math.min(r.width * r.height, 20000); color = c.slice(0, 3); }
    }
    return { host: location.hostname, siteName: meta('meta[property="og:site_name"]'), title: document.title, h1: h1?.innerText || '', description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
      intro: [...document.querySelectorAll('main p, p')].find(p => shown(p) && p.innerText.length > 40)?.innerText || '', color,
      text: document.body.innerText.length, heads: [...document.querySelectorAll('h2,h3')].filter(shown).slice(0, 60).map(n => ({ main: n.tagName === 'H2', text: n.innerText, y: Math.round(n.getBoundingClientRect().top + scrollY) })) };
  });
  if (facts.text < 80) throw new SiteError('The page is almost empty, so there is nothing to film.');
  if (!await allowed(page.url())) throw new SiteError('The website address is not public.');
  return { page, ctx, facts };
}
// gap: room above the heading. A menu that stays at the top of the page needs more, or it covers the heading.
const shot = async (page, y, gap = 0) => {
  await page.evaluate(([v, g]) => {
    scrollTo(0, Math.max(0, v - g)); if (!g) return;
    let menu = 0;
    for (const n of document.querySelectorAll('body *')) {
      const s = getComputedStyle(n), r = n.getBoundingClientRect();
      if ((s.position === 'fixed' || s.position === 'sticky') && s.visibility !== 'hidden' && s.opacity !== '0' && r.top <= 20 && r.bottom > 0 && r.height < innerHeight / 3 && r.width > innerWidth / 2) menu = Math.max(menu, r.bottom);
    }
    if (menu + 24 > g) scrollTo(0, Math.max(0, v - menu - 24));
  }, [y, gap]);
  await sleep(500); return (await page.screenshot({ type: 'jpeg', quality: 90 })).toString('base64');
};

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function html(kind, scenes, w, color, host) {
  const f = FORMATS[kind], [r, g, b] = color ?? [79, 70, 229], c = `rgb(${r},${g},${b})`;
  const size = (t, big) => { const k = t.length; return Math.round((kind === 'wide' ? 1 : 0.94) * (big ? (k < 28 ? 118 : k < 50 ? 92 : k < 80 ? 74 : 60) : (k < 40 ? 66 : k < 80 ? 54 : k < 140 ? 44 : 36))); };
  const body = scenes.map(s => {
    const T = `--a:${s.a.toFixed(3)}s;--d:${s.d.toFixed(3)}s`, words = (t, big) => `<p class="${big ? 'big' : 'txt'}" style="font-size:${size(t, big)}px">${t.split(' ').map((x, i) => `<span style="--i:${i}">${esc(x)}</span>`).join(' ')}</p>`;
    if (!s.img) return `<section class="card" style="${T}">${words(s.show, true)}${s.sub ? `<p class="sub">${esc(s.sub)}</p>` : ''}</section>`;
    return `<section class="film" style="${T}">${words(s.show)}<div class="frame"><div class="bar"><i></i><i></i><i></i><b>${esc(host)}</b></div><div class="glass"><img src="data:image/jpeg;base64,${s.img}"></div></div></section>`;
  }).join('');
  return `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}body{width:${f.w}px;height:${f.h}px;overflow:hidden;color:#fff;font-family:Inter,"Noto Sans","Noto Sans CJK SC",sans-serif;
background:radial-gradient(90% 80% at 85% 0%,rgba(${r},${g},${b},.55),transparent 70%),radial-gradient(80% 70% at 0% 100%,rgba(${r},${g},${b},.32),transparent 70%),#0c0e14}
section{position:absolute;inset:0;display:flex;opacity:0;animation:v var(--d) linear var(--a) both}@keyframes v{0%{opacity:0}.01%{opacity:1}99.99%{opacity:1}100%{opacity:0}}
.card{flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:36px;padding:${kind === 'wide' ? '0 200px' : '0 80px'}}
.big{font-weight:800;line-height:1.1;letter-spacing:-.025em;text-wrap:balance}.txt{font-weight:700;line-height:1.22;letter-spacing:-.01em;text-wrap:balance}
.sub{font-size:44px;font-weight:600;padding:16px 38px;border-radius:99px;background:${c};color:${(r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111' : '#fff'};animation:up .5s cubic-bezier(.2,.8,.2,1) calc(var(--a) + .55s) both}
span{display:inline-block;animation:up .5s cubic-bezier(.2,.8,.2,1) calc(var(--a) + .08s + min(var(--i)*.05s,.7s)) both}@keyframes up{from{opacity:0;transform:translateY(34px)}to{opacity:1;transform:none}}
.film{${kind === 'wide' ? 'flex-direction:row;align-items:center;gap:64px;padding:0 0 0 90px' : 'flex-direction:column;justify-content:center;gap:64px;padding:150px 60px 250px'}}.film>p{${kind === 'wide' ? 'flex:0 0 500px' : 'text-align:center;min-height:200px'}}
.frame{${kind === 'wide' ? 'width:1200px;flex:none' : 'width:900px;align-self:center'};border-radius:22px;overflow:hidden;background:#fff;box-shadow:0 40px 120px rgba(0,0,0,.6);animation:in .7s cubic-bezier(.2,.8,.2,1) var(--a) both}@keyframes in{from{opacity:0;transform:${kind === 'wide' ? 'translateX(120px)' : 'translateY(120px)'}}to{opacity:1;transform:none}}
.bar{height:46px;background:#e9ebf0;display:flex;align-items:center;gap:10px;padding:0 18px;color:#555;font-size:21px}.bar i{width:14px;height:14px;border-radius:9px;background:#c3c7d1}.bar b{font-weight:500;margin-left:16px}
.glass{overflow:hidden;aspect-ratio:${f.view.width}/${f.view.height}}img{display:block;width:100%;transform-origin:50% 30%;animation:z var(--d) linear var(--a) both}@keyframes z{from{transform:scale(1)}to{transform:scale(1.07)}}</style>${body}`;
}

export async function render(url, out, own, models = path.join(here, 'models')) {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  try {
    if (!await allowed(url)) throw new SiteError('The website address could not be found.');
    const shots = {}; let words, color, host;
    for (const [k, f] of Object.entries(FORMATS)) {
      const { page, ctx, facts } = await look(browser, url, f);
      const auto = pick(facts);
      if (k === 'wide') { words = merge(auto, own); color = facts.color; host = facts.host.replace(/^www\./, ''); }
      // The phone layout has its own heading positions, so find the same heading there.
      const y = p => { const h = facts.heads.find(x => pick({ ...facts, heads: [x] }).points[0]?.text === p.auto); return h ? h.y : p.y; };
      const autos = k === 'wide' ? auto.points.map(p => p.text) : shots.autos; shots.autos = autos;
      shots[k] = { top: await shot(page, 0), points: [] };
      for (const [i, p] of words.points.entries()) shots[k].points.push(await shot(page, y({ y: p.y, auto: autos[i] }), f.mobile ? 90 : 130));
      await ctx.close();
    }
    const lines = [{ say: `Meet ${words.name}.`, show: words.name }, { say: words.headline, show: words.headline, at: 'top' }];
    if (words.what && words.what !== words.headline) lines.push({ say: words.what, show: words.what, at: 'top' });
    words.points.forEach((p, i) => lines.push({ say: p.text, show: p.text, at: i }));
    lines.push({ say: `Try ${words.name} today.`, show: `Try ${words.name}`, sub: host });
    const tmp = path.join(out, 'tmp'); fs.mkdirSync(tmp, { recursive: true });
    fs.writeFileSync(path.join(tmp, 'say.json'), JSON.stringify(lines.map(l => l.say)));
    execFileSync('python3', [path.join(here, 'voice.py'), path.join(tmp, 'say.json'), tmp, models], { stdio: ['ignore', 'ignore', 'inherit'] });
    let t = 0;
    for (const [i, l] of lines.entries()) {
      const len = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(tmp, `${i}.wav`)]));
      l.a = t; l.d = Math.ceil(Math.max(len + 0.75, i === lines.length - 1 ? 3.2 : 2.2) * FPS) / FPS; t += l.d;
    }
    const inputs = lines.flatMap((_, i) => ['-i', path.join(tmp, `${i}.wav`)]);
    ff(...inputs, '-filter_complex', lines.map((l, i) => `[${i}]aresample=48000,adelay=${Math.round((l.a + 0.25) * 1000)}:all=1[a${i}]`).join(';') + ';' + lines.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${lines.length}:normalize=0,loudnorm=I=-16:TP=-1.5,apad[o]`, '-map', '[o]', '-ar', '48000', '-t', t.toFixed(3), path.join(tmp, 'voice.wav'));
    for (const [k, f] of Object.entries(FORMATS)) {
      const scenes = lines.map(l => ({ ...l, img: l.at === undefined ? null : l.at === 'top' ? shots[k].top : shots[k].points[l.at] }));
      const page = await browser.newPage({ viewport: { width: f.w, height: f.h } });
      await page.setContent(html(k, scenes, words, color, host)); await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
      const mp4 = path.join(out, `${k}.mp4`);
      const enc = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', path.join(tmp, 'voice.wav'), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'ignore', 'inherit'] });
      const done = once(enc, 'close');
      for (let n = 0; n < Math.round(t * FPS); n++) {
        await page.evaluate(ms => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; } }, n * 1000 / FPS);
        if (!enc.stdin.write(await page.screenshot({ type: 'jpeg', quality: 92 }))) await once(enc.stdin, 'drain');
      }
      enc.stdin.end(); const [code] = await done; if (code) throw new Error('ffmpeg failed');
      await page.close();
      // The free preview: half size, with a mark in the middle and a second one that moves.
      const mark = "drawtext=text='PREVIEW':fontcolor=white@0.42:borderw=2:bordercolor=black@0.3:fontsize=h/9:x=(w-tw)/2:y=(h-th)/2,drawtext=text='launchvideo.norynta.com':fontcolor=white@0.6:borderw=1:bordercolor=black@0.4:fontsize=h/30:x=w-mod(t*40\\,w+tw):y=h*0.9";
      ff('-i', mp4, '-vf', `scale=${f.w / 2}:${f.h / 2},${mark}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '80k', '-movflags', '+faststart', path.join(out, `${k}-preview.mp4`));
    }
    for (const [k, f] of [['wide', 'poster'], ['tall', 'poster-tall']]) ff('-ss', '4', '-i', path.join(out, `${k}-preview.mp4`), '-frames:v', '1', path.join(out, `${f}.jpg`));
    return { words: { name: words.name, headline: words.headline, what: words.what, points: words.points.map(p => p.text) }, seconds: Math.round(t) };
  } finally { await browser.close(); }
}
if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(await render(process.argv[2], process.argv[3] ?? 'out'), null, 1));
