// Picks the words of the video from the page itself. Only the maker's own wording is used.
export const clean = s => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').replace(/ ([.,!?])(?= |$)/g, '$1').trim();
/** Shortens at a sentence or word end. */
export function fit(s, max) {
  s = clean(s);
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1), stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (stop > max * 0.4) return cut.slice(0, stop + 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[\s,;:–—-]+$/, '');
}
const SKIP = /\b(faq|questions?|pricing|plans?|testimonials?|cookies?|privacy|newsletter|subscribe|sign ?up|log ?in|sign ?in|contact|blog|footer|menu|resources|company|legal|trusted by|loved by|reviews?|as seen|changelog|careers|get started|ready to|join|follow us|table of contents|related|404|not found)\b/i;
// Labels of a section, setup steps and questions say nothing good about the product, so they are never a point of the video.
const LABEL = new RegExp('\\?$|^(' + [
  '(how|what|who|why|where) .*', '(the |our |key |main |core |all |top |more |available |featured |popular |\\w+ )?(features?|tools?|benefits?|steps?|examples?|integrations?|limits?|use cases?)',
  '(\\w+ )?(tools?|features?) available( .*)?', '(browse |filter )?by [\\w ]+', '(used|built|made|powered|backed) by .*', '(connect|install|configure|set (it )?up|add (it|this) to|use it in|choose (how|your|a)|before you) .*',
  '(prompts?|things) to try', '(quick ?start|installation|getting started|documentation|overview|introduction|details|demo|compared with|see (it|also).*|you (might|may) also .*|learn more|read more)( .*)?',
  'the (problem|solution|basics|idea|details|\\w+ steps)', '(your .* )?in (\\w+) (easy |simple )?steps',
].join('|') + ')[.:!]?$', 'i');
const words = s => s.split(' ').length;
export function nameOf(page) {
  const host = page.host.replace(/^www\./, '');
  const site = clean(page.siteName);
  if (site && site.length <= 30 && words(site) <= 4) return site;
  const key = host.split('.')[0].replace(/[^a-z0-9]/g, '');
  const part = clean(page.title).split(/\s+[|·•:–—-]\s+|:\s+/).map(clean).find(p => p.length <= 30 && p.toLowerCase().replace(/[^a-z0-9]/g, '').includes(key));
  return part || host;
}
/** name, headline, what it does, then up to three points with the place on the page they came from. */
export function pick(page) {
  const name = nameOf(page), seen = new Set(), low = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const fresh = s => { const k = low(s); if (!k || seen.has(k)) return false; seen.add(k); return true; };
  seen.add(low(name));
  const title = clean(page.title).split(/\s+[|·•–—]\s+|\s+-\s+/).map(clean).filter(p => low(p) !== low(name)).sort((a, b) => b.length - a.length)[0];
  const h1 = clean(page.h1);
  const headline = fit(h1 && words(h1) >= 2 && low(h1) !== low(name) ? h1 : title || h1 || name, 80); fresh(headline);
  const what = fit(page.description || page.intro || '', 150); if (what) fresh(what);
  const points = [];
  // Section titles first. Smaller ones, often names on cards, only fill the gaps.
  for (const h of [...(page.heads ?? [])].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0))) {
    const t = fit(h.text, 80);
    if (points.length === 3) break;
    if (words(t) < 2 || words(t) > 14 || SKIP.test(t) || LABEL.test(t) || !fresh(t)) continue;
    points.push({ text: t, y: h.y });
  }
  points.sort((a, b) => a.y - b.y);
  return { name: fit(name, 40), headline, what, points };
}
/** The maker's own edits replace the picked words, but keep the matching pictures. */
export function merge(auto, own) {
  if (!own) return auto;
  const points = (own.points ?? []).map((t, i) => ({ text: fit(t, 110), y: auto.points[i]?.y ?? 0 })).filter(p => p.text);
  return { name: fit(own.name, 40) || auto.name, headline: fit(own.headline, 110) || auto.headline, what: fit(own.what, 220), points };
}
