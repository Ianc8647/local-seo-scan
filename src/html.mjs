// Turns one HTML page into plain facts. No packages: a small tag reader that copes with messy pages.
const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const INLINE = new Set('a abbr b bdi cite code em font i kbd mark q s small span strong sub sup time u label button wbr'.split(' '));
const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'select', 'textarea']);
const CLOSES = { li: ['li', 'p'], p: ['p'], div: ['p'], section: ['p'], ul: ['p'], ol: ['p'], h1: ['p'], h2: ['p'], h3: ['p'], h4: ['p'], table: ['p'], tr: ['td', 'th', 'tr'], td: ['td', 'th'], th: ['td', 'th'], dt: ['dd', 'dt'], dd: ['dd', 'dt'], option: ['option'] };
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', bull: '•', middot: '·', hellip: '…', raquo: '»', laquo: '«', zwnj: '', shy: '', reg: '®', trade: '™', deg: '°', times: '×', pound: '£', euro: '€', eacute: 'é', frac12: '½' };
const char = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
export const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, h, d, n) => (h ? char(parseInt(h, 16)) : d ? char(Number(d)) : NAMED[n.toLowerCase()] ?? all));
export const tidy = (s) => s.replace(/[\u200b-\u200f\u2060\ufeff\u0000-\u0008\u000e-\u001f\u007f-\u009f]/g, '').replace(/[\s\u00a0\u2000-\u200a]+/g, ' ').trim();
const attrs = (s) => { const o = {}; for (const m of s.matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) o[m[1].toLowerCase()] ??= decode(m[2] ?? m[3] ?? m[4] ?? ''); return o; };
const MENU = /(^|[\s_-])(nav|navbar|navigation|menu|footer|breadcrumbs?|sidebar)($|[\s_-])/i, WRAP = /wrap|container|content|has-|with-|no-/i;

/** Bytes to words, by whatever the page says it's written in. */
export function words(buf, type = '') {
  const b = new Uint8Array(buf), head = new TextDecoder('latin1').decode(b.subarray(0, 2048)), name = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : b[0] === 0xef && b[1] === 0xbb ? 'utf-8' : type.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
  try { return new TextDecoder(name).decode(b); } catch { return new TextDecoder().decode(b); }
}

export function readPage(html, url) {
  const page = { url, title: '', description: '', siteName: '', h1: '', noindex: false, canonical: '', blocks: [], links: [], tels: [], mails: [], ld: [], brokenLd: 0, form: false, scripts: 0 };
  const stack = []; let block = null, link = null, base = url;
  const inMenu = () => stack.at(-1)?.menu ?? false, end = () => { if (block) { block.text = tidy(block.text); if (block.text) page.blocks.push(block); } block = null; };
  const add = (t) => { block ??= { text: '', menu: inMenu(), tag: [...stack].reverse().find((x) => !INLINE.has(x.name))?.name ?? '', links: [] }; block.text += t; };
  const closeLink = () => {
    if (!link) return; const l = link; link = null; l.text = tidy(l.text) || l.label;
    if (/^tel:/i.test(l.href)) page.tels.push({ shown: l.text, dial: l.href.slice(4) });
    else if (/^mailto:/i.test(l.href)) page.mails.push({ shown: l.text, to: l.href.slice(7).split('?')[0] });
    else { let u; try { u = new URL(l.href, base); } catch { return; } if (!/^(https?|file):$/.test(u.protocol)) return; const it = { url: u.href.split('#')[0], text: l.text, menu: l.menu, hash: l.href.startsWith('#') }; page.links.push(it); block?.links.push(it); }
  };
  const pop = (name) => { const i = stack.findLastIndex((t) => t.name === name); if (i < 0) return; if (stack.slice(i).some((t) => t.name === 'a')) closeLink(); stack.length = i; };
  const RE = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</gi; let m;
  while ((m = RE.exec(html))) {
    const name = m[2]?.toLowerCase();
    if (!name) { if (!m[0].startsWith('<!--')) { const t = decode(m[0]); if (block || t.trim()) add(t); if (link) link.text += t; } continue; }
    if (m[1]) { if (!INLINE.has(name)) end(); pop(name); continue; }
    const a = attrs(m[3]);
    if (name === 'title' || SKIP.has(name)) {
      const stop = new RegExp(`</${name}\\s*>`, 'gi'); stop.lastIndex = RE.lastIndex; const e = m[3].endsWith('/') && name === 'svg' ? null : stop.exec(html), body = e ? html.slice(RE.lastIndex, e.index) : ''; if (e) RE.lastIndex = stop.lastIndex;
      if (name === 'title') page.title ||= tidy(decode(body));
      if (name === 'script') { page.scripts++; if (/ld\+json/i.test(a.type ?? '')) try { page.ld.push(JSON.parse(body.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, ''))); } catch { page.brokenLd++; } }
      continue;
    }
    if (name === 'base' && a.href) try { base = new URL(a.href, url).href; } catch { /* keep the page's own address */ }
    if (name === 'meta' && /^description$/i.test(a.name)) page.description ||= tidy(a.content ?? '');
    if (name === 'meta' && a.property === 'og:site_name') page.siteName ||= tidy(a.content ?? '');
    if (name === 'meta' && /^(robots|googlebot)$/i.test(a.name ?? '') && /noindex|none/i.test(a.content ?? '')) page.noindex = true;
    if (name === 'link' && /canonical/i.test(a.rel ?? '') && a.href) try { page.canonical = new URL(a.href, url).href; } catch { /* not an address */ }
    if (name === 'form' && !/search/i.test(`${a.role} ${a.class} ${a.id} ${a.action}`)) page.form = true;
    if (name === 'img' && link && a.alt) link.label ||= tidy(a.alt);
    if (name === 'br') { add(' '); if (link) link.text += ' '; }
    if (!INLINE.has(name) && name !== 'br' && name !== 'img') end();
    if (VOID.has(name)) continue;
    for (const c of CLOSES[name] ?? []) { const i = stack.findLastIndex((t) => t.name === c); if (i >= 0 && !stack.slice(i + 1).some((t) => /^(ul|ol|table|div|section|dl)$/.test(t.name))) pop(c); }
    const menu = !/^(html|body|main|article)$/.test(name) && (/^(nav|footer|aside)$/.test(name) || (name === 'header' && !stack.some((t) => /^(main|article|section)$/.test(t.name))) || /navigation|contentinfo/.test(a.role ?? '') || (!INLINE.has(name) && `${a.class ?? ''} ${a.id ?? ''}`.split(/\s+/).some((c) => MENU.test(c) && !WRAP.test(c))));
    // A page with thousands of unclosed tags would crawl, so very deep ones aren't tracked
    if (stack.length < 600) stack.push({ name, menu: menu || inMenu() });
    if (name === 'a' && a.href !== undefined) { closeLink(); link = { href: a.href.trim(), text: '', label: tidy(a['aria-label'] ?? a.title ?? ''), menu: inMenu() }; block ??= { text: '', menu: inMenu(), tag: 'a', links: [] }; }
    if (name === 'h1' && !page.h1) page.h1 = null;
  }
  closeLink(); end();
  page.h1 = page.blocks.find((b) => b.tag === 'h1')?.text ?? '';
  page.text = page.blocks.map((b) => b.text).join('\n'); page.words = page.text.split(/\s+/).filter(Boolean).length;
  return page;
}
