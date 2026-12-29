// Picks the rivals off the map, reads their websites, and lines them up against yours.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { sort } from './checks.mjs';
import { readSite } from './crawl.mjs';
import { trade } from './trades.mjs';
const LISTINGS = /(?:^|\.)(facebook|instagram|linkedin|google|goo|yelp|hipages|yellowpages|oneflare|airtasker|truelocal|localsearch|wordofmouth|servicecentral|linktr|wixsite|business\.site|blogspot|wordpress|weebly|squarespace|youtube|tiktok|bit|whitepages|healthengine|hotdoc|fresha|mindbodyonline)\.[a-z.]+$/i;
export const host = (u) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

/** kept, and what was left out and why. A shut business, a supplier or a double isn't a rival. */
export function pick(places, t, mine) {
  const kept = [], out = { shut: 0, supplier: 0, double: 0, you: 0 }, seen = new Map(); let elsewhere = 0;
  for (const p of places) {
    const filed = t.kind.test(p.kind); if (!filed && !t.name.test(p.name)) continue;
    if (/store|supplier|wholesal|school|manufactur/.test(p.kind) || t.not.test(p.name)) { out.supplier++; continue; } if (p.closed) { out.shut++; continue; }
    const h = host(p.web), site = h && !LISTINGS.test(h) ? h : ''; if (mine && site === mine) { out.you++; continue; }
    const keys = [site && `w${site}`, p.phone.length > 7 && `p${p.phone.slice(-8)}`, `n${p.name.toLowerCase().replace(/\b(pty|ltd|the|and|services?)\b|[^a-z0-9]/g, '')}`].filter(Boolean), twin = keys.map((k) => seen.get(k)).find((x) => x && !(site && x.site && x.site !== site));
    if (twin) { out.double++; twin.site ||= site; for (const k of keys) seen.set(k, twin); continue; }
    if (!filed) elsewhere++; const r = { name: p.name, site, km: p.km, town: p.town, lat: p.lat, lon: p.lon }; for (const k of keys) seen.set(k, r); kept.push(r);
  }
  return { kept, out, elsewhere };
}

const about = (p) => `${new URL(p.url).pathname.replace(/[-_/]+/g, ' ')} | ${p.h1} | ${p.title}`, POST = /\/(blog|news|guides?|articles?|posts?)\/|\/\d{4}\/\d\d\//i;
export function read(site, t, known) {
  const { areas } = sort(site.pages, { known }), towns = new Map(areas.map((a) => [a.town.toLowerCase(), new URL(a.page.url).pathname])), jobs = new Map(), text = site.pages.map((p) => p.text).join('\n');
  for (const j of t.jobs) { const p = site.pages.slice(1).find((x) => !POST.test(x.url) && !areas.some((a) => a.page === x) && j.re.test(about(x).split(' | ').slice(0, 2).join(' | '))); if (p) jobs.set(j.name, new URL(p.url).pathname); }
  return { towns, names: new Map(areas.map((a) => [a.town.toLowerCase(), a.town])), jobs, pages: site.pages.length, left: site.left, text };
}
export function compare(you, rivals, t) {
  const row = (name, has, said) => ({ name, rivals: rivals.filter((r) => has(r.read)).map((r) => ({ site: r.site, path: has(r.read) })), you: you ? has(you) ?? (said(you.text) ? 'mentioned' : null) : undefined }), names = new Map([...rivals.map((r) => r.read), ...(you ? [you] : [])].flatMap((r) => [...r.names]));
  const word = (n) => new RegExp(`\\b${n.replace(/[^\w ]/g, '.')}\\b`, 'i'), by = (a, b) => b.rivals.length - a.rivals.length || a.name.localeCompare(b.name);
  return { towns: [...names].map(([k, n]) => row(n, (r) => r.towns.get(k), (x) => word(n).test(x))).sort(by), jobs: t.jobs.map((j) => row(j.name, (r) => r.jobs.get(j.name), (x) => j.re.test(x))).filter((r) => r.rivals.length || (r.you && r.you !== 'mentioned')).sort(by) };
}

let held;
/** Towns of the world with a map point each, from GeoNames (CC BY 4.0). */
export const towns = async () => (held ??= gunzipSync(await readFile(new URL('../data/towns.tsv.gz', import.meta.url))).toString().split('\n').map((l) => { const [name, country, adminCode, population, lat, lon] = l.split('\t'); return { name, country, adminCode, population: Number(population), lat: Number(lat), lon: Number(lon) }; }));
const US = 'Alabama AL Alaska AK Arizona AZ Arkansas AR California CA Colorado CO Connecticut CT Delaware DE Florida FL Georgia GA Hawaii HI Idaho ID Illinois IL Indiana IN Iowa IA Kansas KS Kentucky KY Louisiana LA Maine ME Maryland MD Massachusetts MA Michigan MI Minnesota MN Mississippi MS Missouri MO Montana MT Nebraska NE Nevada NV New Hampshire NH New Jersey NJ New Mexico NM New York NY North Carolina NC North Dakota ND Ohio OH Oklahoma OK Oregon OR Pennsylvania PA Rhode Island RI South Carolina SC South Dakota SD Tennessee TN Texas TX Utah UT Vermont VT Virginia VA Washington WA West Virginia WV Wisconsin WI Wyoming WY'.match(/[A-Z][a-z]+(?: [A-Z][a-z]+)* [A-Z]{2}/g).map((x) => [x.slice(0, -3), x.slice(-2)]);
const REGIONS = new Map(), region = (country, code, ...names) => { for (const n of names) { const k = n.toUpperCase(); REGIONS.set(k, [...(REGIONS.get(k) ?? []), { country, code }]); } };
for (const [c, ...n] of [['01', 'ACT', 'Australian Capital Territory'], ['02', 'NSW', 'New South Wales'], ['03', 'NT', 'Northern Territory'], ['04', 'QLD', 'Queensland'], ['05', 'SA', 'South Australia'], ['06', 'TAS', 'Tasmania'], ['07', 'VIC', 'Victoria'], ['08', 'WA', 'Western Australia']]) region('AU', c, ...n);
for (const [c, ...n] of [['01', 'AB', 'Alberta'], ['02', 'BC', 'British Columbia'], ['03', 'MB', 'Manitoba'], ['04', 'NB', 'New Brunswick'], ['05', 'NL', 'Newfoundland and Labrador'], ['07', 'NS', 'Nova Scotia'], ['08', 'ON', 'Ontario'], ['09', 'PE', 'Prince Edward Island'], ['10', 'QC', 'Quebec'], ['11', 'SK', 'Saskatchewan']]) region('CA', c, ...n);
for (const [c, ...n] of [['ENG', 'England'], ['SCT', 'Scotland'], ['WLS', 'Wales'], ['NIR', 'Northern Ireland']]) region('GB', c, ...n);
for (const [n, c] of US) region('US', c, n, c);
const COUNTRY = new Map([['UK', 'GB'], ['USA', 'US']]), called = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }), AZ = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']; for (const a of AZ) for (const b of AZ) { const n = called.of(a + b); if (n && !COUNTRY.has(n.toUpperCase()) && !(a + b === 'UK')) { COUNTRY.set(n.toUpperCase(), a + b); COUNTRY.set(a + b, a + b); } }
export async function spot(s, log) {
  const m = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/); if (m) return { lat: Number(m[1]), lon: Number(m[2]), label: s };
  const cities = await towns(), simple = (x) => x.toLowerCase().replace(/[.'’]/g, '').replace(/\bsaint\b/g, 'st'), known = (w) => REGIONS.has(w.toUpperCase()) || COUNTRY.has(w.toUpperCase());
  const search = (parts) => { const town = simple(parts[0]), named = cities.filter((c) => { const n = simple(c.name); return n === town || n.startsWith(`${town} upon `) || n.startsWith(`${town} on `); });
    // “CA” is Canada if there's a town of that name there, and California if there isn't
    return named.filter((c) => parts.slice(1).map((w) => w.toUpperCase()).every((w) => { const land = COUNTRY.get(w); return land && named.some((x) => x.country === land) ? c.country === land : (REGIONS.get(w) ?? []).some((r) => r.country === c.country && r.code === c.adminCode); })).sort((x, y) => y.population - x.population); };
  let parts = s.split(',').map((x) => x.trim()).filter(Boolean), hit = parts.length ? search(parts) : [];
  // “Newcastle NSW” without the comma
  if (!hit.length && parts.length === 1) { const w = parts[0].split(/\s+/); for (let n = 1; n < w.length && n < 4 && !hit.length; n++) { const end = w.slice(-n).join(' '); if (known(end)) { const p = [w.slice(0, -n).join(' '), end]; if ((hit = search(p)).length) parts = p; } } }
  if (!hit.length) throw new Error(`Couldn’t find ${s}. Write it like “Newcastle, NSW”, use a bigger town nearby, or give a map point like “-32.93,151.78”.`);
  const c = hit[0], where = (x) => { const r = [...REGIONS].find(([k, v]) => k.length > 3 && v.some((q) => q.country === x.country && q.code === x.adminCode))?.[0]; return `${x.name}, ${r ? `${r.toLowerCase().replace(/\b(?!and\b)\w/g, (l) => l.toUpperCase())}, ` : ''}${called.of(x.country) ?? x.country}`; };
  if (parts.length === 1 && hit[1] && hit[1].population * 5 > c.population) throw new Error(`There’s more than one ${c.name}. Say which: ${hit.slice(0, 4).map(where).join('; ')}.`);
  const note = hit.length > 1 ? `There’s more than one ${c.name}. This used ${where(c)}.` : ''; if (note) log(note); return { lat: c.lat, lon: c.lon, label: `${c.name}, ${c.country}`, note };
}

/** The whole job: find them, read them, compare them. */
export async function findRivals(o) {
  const t = trade(o.trade), { km = 20, top = 8, max = 60, log = () => {} } = o, me = o.site ? host(o.site) : ''; let map = null, places = []; const list = (o.rivals ?? []).map((s) => ({ name: s, site: host(s), url: s }));
  if (o.near) { const p = await spot(o.near, log), { placesNear } = await import('./map.mjs'), got = await placesNear(p.lat, p.lon, Math.min(Math.max(km * 2, 40), 120), log); places = got.places; map = { ...pick(places.filter((x) => x.km <= km), t, me), release: got.release, label: p.label, km }; }
  const count = {}; for (const p of places) if (p.town) count[p.town] = (count[p.town] ?? 0) + 1; const known = Object.keys(count).filter((k) => count[k] >= 5 && k.length > 3);
  const queue = list.length ? [...list] : map.kept.filter((r) => r.site), want = Math.min(list.length || top, queue.length), done = [], failed = [], busy = [];
  log(`Reading ${want} rival websites`);
  const next = async () => { while (queue.length && done.length + busy.length < want && failed.length < want * 2) { const r = queue.shift(); busy.push(r); try { const s = await readSite(r.url ?? r.site, { max, local: o.local }); if (s.pages.reduce((n, p) => n + p.words, 0) < 100) throw new Error('almost no words without scripts'); r.read = read(s, t, known); done.push(r); } catch (e) { failed.push({ site: r.site, why: e.message }); } busy.splice(busy.indexOf(r), 1); } };
  while (queue.length && done.length < want && failed.length < want * 2) await Promise.all(Array.from({ length: 6 }, next));
  const you = o.pages ? read({ pages: o.pages, left: o.left ?? 0 }, t, known) : null; if (!done.length) throw new Error('None of the rival websites could be read.'); done.sort((x, y) => (x.km ?? 0) - (y.km ?? 0));
  const r = compare(you, done, t), n = done.length, gaps = (rows) => rows.filter((x) => you && x.rivals.length >= 2 && (!x.you || x.you === 'mentioned')), slim = done.map((d) => ({ name: d.name, site: d.site, km: d.km, pages: d.read.pages, more: d.read.left, towns: d.read.towns.size, jobs: d.read.jobs.size }));

  return { trade: t.label, map: map && { near: map.label, km, count: map.kept.length, withSite: map.kept.filter((k) => k.site).length, elsewhere: map.elsewhere, leftOut: map.out, release: map.release }, named: list.length > 0, you: you && { site: me, pages: you.pages, more: you.left, towns: you.towns.size, jobs: you.jobs.size }, rivals: slim, failed, towns: r.towns, jobs: r.jobs, gaps: [...gaps(r.jobs), ...gaps(r.towns)] };
}
