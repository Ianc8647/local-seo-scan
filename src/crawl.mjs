import http from 'node:http';
import https from 'node:https';
// Reads a live website politely, or a folder of HTML files. It only reads: it never fills in a form or rings a number.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { readPage, words } from './html.mjs';

const AGENT = 'local-seo-scan/1.0', FILES = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|zip|docx?|xlsx?|mp[34]|mov|webm|woff2?|ics)$/i, NOISE = /\/(wp-admin|wp-json|wp-login|cart|checkout|my-account|feed|tag|author|cdn-cgi)(\/|$)|\/page\/\d+/i;
const bare = (h) => h.replace(/^www\./, '').toLowerCase();
const plain = (s) => { try { return decodeURI(s); } catch { return s; } };
/** One name for a page, however it's linked: with or without www, index, .html, a slash or tracking tags. */
export const key = (u) => { const x = new URL(u), id = x.search.match(/[?&]((?:page_id|p)=\d+)/)?.[1]; return `${bare(x.host)}${plain(x.pathname).replace(/\/(index\.(html?|php))?$/i, '').replace(/\.html?$/i, '') || '/'}${id ? `?${id}` : ''}`.toLowerCase(); };

// Never read the person's own computer or network, even if a website redirects there
const inside = new BlockList(); for (const [a, n] of [['224.0.0.0', 3], ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['198.18.0.0', 15]]) inside.addSubnet(a, n, 'ipv4'); for (const [a, n] of [['::', 96], ['64:ff9b::', 96], ['2002::', 16], ['fec0::', 10], ['ff00::', 8], ['fc00::', 7], ['fe80::', 10]]) inside.addSubnet(a, n, 'ipv6');
export async function isPrivate(u) { const h = new URL(u).hostname.replace(/^\[|\]$/g, ''); if (/(^|\.)(localhost|local|internal)$/i.test(h)) return true; const all = isIP(h) ? [{ address: h, family: isIP(h) }] : await lookup(h, { all: true }).catch(() => []); return all.some((a) => inside.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4')); }

function rules(txt) {
  const groups = []; let g = null, open = false;
  for (const line of txt.split(/\r?\n/)) { const m = line.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/); if (!m) continue; const k = m[1].toLowerCase();
    if (k === 'user-agent') { if (!open) groups.push(g = { who: [], rules: [] }); g.who.push(m[2].toLowerCase()); open = true; } else if (k === 'allow' || k === 'disallow') { open = false; if (g && m[2]) g.rules.push({ ok: k === 'allow', path: m[2] }); } else if (k !== 'sitemap') open = false; }
  const mine = groups.filter((x) => x.who.includes('local-seo-scan')), use = (mine.length ? mine : groups.filter((x) => x.who.includes('*'))).flatMap((x) => x.rules);
  const test = (p, path) => { const end = p.endsWith('$'), bits = (end ? p.slice(0, -1) : p).split(/\*+/); if (!path.startsWith(bits[0])) return false; let at = bits[0].length; for (const b of bits.slice(1, end ? -1 : undefined)) { const i = path.indexOf(b, at); if (i < 0) return false; at = i + b.length; } return !end || (bits.length === 1 ? path.length === at : path.length - bits.at(-1).length >= at && path.endsWith(bits.at(-1))); };
  return (path) => { let best = { ok: true, path: '' }; for (const r of use) if (test(r.path, path) && (r.path.length > best.path.length || (r.path.length === best.path.length && r.ok))) best = r; return best.ok; };
}

function publicLookup(name, options, callback) {
  lookup(name, { all: true }).then(rows => {
    if (!rows.length || rows.some(a => inside.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4')))
      return callback(new Error('Private or unresolved address'));
    callback(null, ...(options.all ? [rows] : [rows[0].address, rows[0].family]));
  }, callback);
}

export async function readSite(start, { max = 80, onPage = () => {}, local = false } = {}) {
  const policies = new Map(), issues = [], lists = [], skipped = [];
  let last = 0;
  async function get(url, tries = 0, robot = false) {
    try {
      for (let i = 0; i < 8; i++) {
        const u = new URL(url);
        if (!/^https?:$/.test(u.protocol) || u.username || u.password ||
            (!local && (u.port || await isPrivate(url)))) throw Error('a private address or unsupported URL');
        if (!robot) {
          if (!policies.has(u.origin)) {
            const r = await get(u.origin + '/robots.txt', 0, true);
            if (![200,404,410].includes(r.status) || (r.status === 200 && r.truncated))
              throw Error('Could not check robots.txt');
            const txt = r.status === 200 && !/<html/i.test(r.body) ? r.body : '';
            policies.set(u.origin, { txt, allowed: rules(txt) });
          }
          if (!policies.get(u.origin).allowed(u.pathname + u.search)) throw Error('Blocked by robots.txt');
        }
        if (!local) await new Promise(done => setTimeout(done, Math.max(0, last + 450 - Date.now())));
        last = Date.now();
        const request = u.protocol === 'https:' ? https : http;
        const r = await new Promise((resolve, reject) => request.get(u, {
          headers: { 'user-agent': AGENT, accept: 'text/html,application/xml,*/*;q=0.5' },
          agent: false, lookup: local ? undefined : publicLookup, signal: AbortSignal.timeout(15000)
        }, resolve).on('error', reject));
        const status = r.statusCode, type = r.headers['content-type'] ?? '';
        if (status >= 300 && status < 400 && r.headers.location) {
          r.destroy();
          url = new URL(r.headers.location, u).href;
          continue;
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of r) {
          size += chunk.length;
          if (size > 4e6) break;
          chunks.push(chunk);
        }
        const truncated = size > 4e6;
        return { url, status, type, truncated, body: truncated ? '' : words(Buffer.concat(chunks), type), robots: r.headers['x-robots-tag'] };
      }
      throw Error('Too many redirects');
    } catch (e) { return { status: 0, url, type: '', body: '', why: e.message }; }
  }
  let first = await get(/^https?:/i.test(start) ? start : `https://${start}`);
  if (!first.status && !/^https?:/i.test(start)) first = await get(`http://${start}`);
  if (!first.status) throw new Error(`Couldn't open ${start} (${first.why}). Check the address.`);
  if (first.status >= 400) throw new Error(`${first.url} answered with ${first.status}. ${[401, 403, 429, 503].includes(first.status) ? 'It may be blocking tools like this one. Save the pages to a folder and check that instead.' : 'Check the address.'}`);
  const root = new URL(first.url), site = bare(root.host),  { txt, allowed } = policies.get(root.origin);
  if (!allowed(root.pathname)) throw new Error(`${root.host} asks tools not to read it, in its robots.txt, so this stopped.`);
  const mine = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && bare(x.host) === site && !FILES.test(x.pathname) && !NOISE.test(x.pathname) && allowed(x.pathname); } catch { return false; } };
  const maps = [...txt.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]); const declared = maps.length; if (!maps.length) maps.push(new URL('/sitemap.xml', root).href, new URL('/sitemap_index.xml', root).href);
  const listed = []; for (let i = 0; i < maps.length && i < 12; i++) { let u; try { u = new URL(maps[i], root); } catch { continue; } if (bare(u.host) !== site) continue; const g = await get(u.href, 0); if (g.status !== 200 || !/<(?:urlset|sitemapindex)\b/i.test(g.body) || !/<loc>/i.test(g.body)) {
    if (declared || ![404,410].includes(g.status)) issues.push([u.href, g.why || (g.status === 200 ? 'Empty or invalid sitemap' : 'HTTP ' + g.status)]);
    continue;
  }
  lists.push(u.href); const locs = [...g.body.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => m[1].replace(/&amp;/g, '&')); if (/<sitemapindex/i.test(g.body)) maps.push(...locs.filter((l) => !/(tag|author|product|attachment|category)[\w-]*sitemap/i.test(l))); else listed.push(...locs); }
  const seen = new Set(), queue = [], later = [], pages = [], dead = [], from = new Map(), moved = new Map(); let stopped = '', found = 0;
  const plan = (u, list, src) => { if (!mine(u)) return; const x = new URL(u), k = key(u), id = k.match(/\?(.+)$/)?.[1]; x.search = id ? `?${id}` : ''; x.hash = ''; if (src) { if (!from.has(k)) from.set(k, new Set()); from.get(k).add(src); } if (seen.has(k)) return; seen.add(k); found++; list.push(x.href); };
  const take = (g, asked) => {
    if (g.status === 404 || g.status === 410) { dead.push({ url: asked, key: key(asked) }); return; }
    if (g.status === 429 || g.status === 503) { stopped = `The website asked us to slow down after ${pages.length} pages, so we stopped there.`; return; }
    if (g.status !== 200 || !g.body || !/html/i.test(g.type) || !mine(g.url)) { skipped.push(asked); return; }
    const k = key(g.url); if (key(asked) !== k) moved.set(key(asked), g.url); seen.add(k); if (pages.some((p) => p.key === k)) return;
    const p = readPage(g.body, g.url); p.key = k; if (/noindex|none/i.test(g.robots ?? '')) p.noindex = true; pages.push(p); onPage(pages.length);
    for (const l of p.links) if (!l.hash) plan(l.url, l.menu || pages.length === 1 ? queue : later, g.url);
  };
  seen.add(key(root.href)); found++; take(first, first.url); for (const u of listed) plan(u, later);
  const next = async () => { while (!stopped && pages.length < max && (queue.length || later.length)) { const u = queue.shift() ?? later.shift(); take(await get(u), u);  } };
  while (!stopped && pages.length < max && (queue.length || later.length)) await next();
  if (!pages.length) throw new Error(stopped || `${root.host} opened, but there was no page to read.`);
  for (const p of pages) for (const l of p.links) l.url = moved.get(key(l.url)) ?? l.url;
  return { name: root.host, lists, issues, skipped, listed: new Set(listed.filter(mine).map(key)), incomplete: maps.length > 12 || !!issues.length || !!skipped.length || !!stopped,
    deadListed: dead.filter(d => listed.some(u => mine(u) && key(u) === d.key)), pages: pages.slice(0, max), dead: dead.map((d) => ({ ...d, from: [...(from.get(d.key) ?? [])] })).filter((d) => d.from.length), left: queue.length + later.length, found, stopped };
}

export async function readFolder(dir, { onPage = () => {} } = {}) {
  const root = resolve(dir), files = (await readdir(root, { recursive: true })).filter((f) => /\.html?$/i.test(f) && !/node_modules/.test(f)).sort((a, b) => a.split('/').length - b.split('/').length || (/^index/.test(b) - /^index/.test(a)) || a.localeCompare(b)), pages = [], dead = new Map();
  if (!files.length) throw new Error(`No HTML files in ${dir}`);
  const at = (f) => 'http://folder.example/' + relative(root, join(root, f)).split('\\').join('/');
  for (const f of files) { const p = readPage(words(await readFile(join(root, f))), at(f)); p.key = key(p.url); pages.push(p); onPage(pages.length); }
  const have = new Set(pages.map((p) => p.key)); for (const p of pages) for (const l of p.links) if (l.url.startsWith('http://folder.example/') && !FILES.test(new URL(l.url).pathname) && !NOISE.test(new URL(l.url).pathname) && !have.has(key(l.url))) { if (!dead.has(l.url)) dead.set(l.url, new Set()); dead.get(l.url).add(p.url); }
  return { name: pathToFileURL(root).pathname.split('/').pop(), folder: true, pages, dead: [...dead].map(([url, s]) => ({ url, from: [...s] })), left: 0, found: pages.length, stopped: '' };
}
