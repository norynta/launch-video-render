// Takes waiting videos from the service, makes them and hands the files back. Logs carry no customer data.
import fs from 'node:fs';
import path from 'node:path';
import { render, SiteError } from './render.mjs';
const API = 'https://launchvideo.norynta.com/render', AUD = 'launchvideo.norynta.com';
// A fresh GitHub identity token for each call: they expire within minutes.
async function call(method, p, body, type = 'application/json') {
  const t = await fetch(`${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${AUD}`, { headers: { authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } }).then(r => r.json());
  const r = await fetch(API + p, { method, body, headers: { authorization: `Bearer ${t.value}`, 'content-type': type }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`service answered ${r.status}`);
  return r.status === 204 ? null : r.json();
}
for (let n = 0; n < 4; n++) {
  const job = await call('POST', '/claim', '{}');
  if (!job) { console.log('Nothing waiting.'); break; }
  const out = path.join('out', String(n));
  try {
    const { words, seconds } = await render(job.url, out, job.words);
    for (const f of ['wide.mp4', 'tall.mp4', 'wide-preview.mp4', 'tall-preview.mp4', 'poster.jpg', 'poster-tall.jpg']) await call('PUT', `/${job.id}/${f}`, fs.readFileSync(path.join(out, f)), 'application/octet-stream');
    await call('POST', `/${job.id}/done`, JSON.stringify({ words, seconds }));
    console.log('One video finished.');
  } catch (e) {
    const known = e instanceof SiteError;
    console.log(known ? 'The site could not be filmed.' : `Failed: ${e?.name ?? 'error'}`);
    await call('POST', `/${job.id}/failed`, JSON.stringify({ reason: known ? e.message : 'Something went wrong while making the video.', final: known }));
  }
  fs.rmSync(out, { recursive: true, force: true });
}
