// Every town around one business: who else is there, whether it has a page, whether Google shows it, and where it ranks.
import { placesNear } from './map.mjs';
import { propertyFor, searchRows, Setup } from './google.mjs';
import { host, pick, read, spot } from './rivals.mjs';
import { readSite } from './crawl.mjs';
import { trade } from './trades.mjs';

const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1], away = (a, b) => Math.hypot((a.lon - b.lon) * 111.32 * Math.cos(a.lat * Math.PI / 180), (a.lat - b.lat) * 110.57);
const word = (n) => new RegExp(`(?<![\\w-])${n.toLowerCase().replace(/[^\w ]/g, '.?').replace(/ +/g, '[ -]?')}(?![\\w-])`, 'i');
export function townsIn(places, km, least = 8) {
  const g = new Map(); for (const p of places) { const k = p.town.trim().toLowerCase(); if (k.length < 3 || /\d/.test(k)) continue; if (!g.has(k)) g.set(k, { names: {}, lat: [], lon: [] }); const t = g.get(k); t.names[p.town.trim()] = (t.names[p.town.trim()] ?? 0) + 1; t.lat.push(p.lat); t.lon.push(p.lon); }
  return [...g.values()].filter((t) => t.lat.length >= least).map((t) => { const n = Object.entries(t.names).sort((a, b) => b[1] - a[1])[0][0]; return { town: /[a-z]/.test(n) ? n : n.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()), businesses: t.lat.length, lat: mid(t.lat), lon: mid(t.lon) }; });
}
/** Adds up the searches that name each town. rows have a query, and pages have a query and the page Google showed. */
export function searchesFor(towns, rows, pages = [], brand = null) {
  // The longest name wins, so “Belmont North” isn't counted for Belmont as well. Of two spellings, the first one given wins
  const bare = (t) => t.replace(/[^\p{L}]/gu, '').length, T = [...towns].sort((a, b) => bare(b) - bare(a)).map((t) => [t, word(t)]), which = (q) => T.find(([, re]) => re.test(q))?.[0], out = new Map(towns.map((t) => [t, { clicks: 0, impressions: 0, weight: 0, queries: [], pages: new Map() }]));
  for (const r of rows) { const t = brand?.(r.query) ? null : which(r.query); if (!t) continue; const o = out.get(t); o.clicks += r.clicks; o.impressions += r.impressions; o.weight += r.position * r.impressions; o.queries.push(r); }
  for (const r of pages) { const t = brand?.(r.query) ? null : which(r.query); if (t) { const m = out.get(t).pages, p = path(r.page); m.set(p, (m.get(p) ?? 0) + r.impressions); } }
  return new Map([...out].map(([t, o]) => [t, { clicks: o.clicks, impressions: o.impressions, position: o.impressions ? Math.round(o.weight / o.impressions * 10) / 10 : null, pageGoogleShows: [...o.pages].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, top: o.queries.sort((a, b) => b.impressions - a.impressions).slice(0, 3).map((q) => ({ query: q.query, impressions: q.impressions, clicks: q.clicks, position: q.position })) }]));
}
const path = (u) => { try { return new URL(u).pathname; } catch { return u; } }, tidy = (p) => p.replace(/\/$/, '').toLowerCase();
/** Spots searches for the business by name, going by its web address. An address like newcastleplumber.com.au has no name of its own in it. */
export function brandOf(site, towns, t) { const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, ''), label = flat(site.split('.')[0]); let own = label; for (const n of [...towns].sort((a, b) => b.length - a.length)) if (n.length > 3) own = own.replace(flat(n), ''); const said = own; own = own.replace(t.name, '').replace(/plumb(ing|ers?)|electric(al|ians?)|roof(ing|ers?)|build(ing|ers?)|dent(al|ists?)|paint(ing|ers?)|services?|group|local|best|the|and|co$/g, ''); return own.length < 3 ? null : (q) => flat(q).includes(said) || flat(q).includes(label); }
/** What the numbers say about a town, in words. The person still has to want work there. */
export function next(t, { site, search, left = 0, least = 30 }) {
  const g = t.google, page = t.page && t.page !== 'mentioned' ? t.page : null, shown = g?.pageGoogleShows;
  if (!site) return [5, t.rivals ? `${t.rivals} on the map here` : 'None on the map here'];
  if (page && g?.impressions) { if (shown && tidy(shown) !== tidy(page)) return [2, `You have a page, but Google mostly shows ${shown}`]; return g.position > 10 ? [2, 'You have a page, but it sits past the first ten'] : [6, 'Your page is showing in the first ten']; }
  if (page) return search ? [3, 'You have a page, but no searches that name the town show up'] : [6, 'You have a page'];
  const none = left ? 'found no page for it in the ones we read' : 'you have no page for it';
  if (g?.impressions >= least) return [1, `People search this town by name and see you, but ${none}`];
  if (g?.impressions) return [4, `A few searches name this town, and ${none}`];
  return [5, left ? 'No page found in the ones we read' : t.page ? 'You mention it, but have no page' : 'No page and no mention'];
}

export async function scanArea({ site, trade: job, near, km = 30, days = 90, pages = 80, log = () => {} }) {
  if (!(km > 0 && km <= 100)) throw new Error('km can be up to 100.'); const t = trade(job), me = site ? host(site) : '', base = await spot(near, log), got = await placesNear(base.lat, base.lon, km, log), all = pick(got.places, t, me), every = townsIn(got.places, km, 1), towns = every.filter((x) => x.businesses >= 8), small = every.filter((x) => x.businesses < 8 && x.businesses > 2).sort((a, b) => b.businesses - a.businesses).map((x) => x.town), notes = base.note ? [base.note] : [], home = {};
  if (!towns.length) throw new Error(`The map has no towns within ${km} km of ${base.label}. Try a bigger distance.`);
  let mine = null, web = null; if (site) { log(`Reading ${site}`); web = await readSite(site, { max: pages }); mine = read(web, t, towns.map((x) => x.town)); home.says = `${web.pages[0].h1} ${web.pages[0].title}`; if (web.left) notes.push(`Read ${web.pages.length} pages of the website. At least ${web.left} more weren’t read, so a town page could be missed.`); }
  let property = null, found = null; if (!site) notes.push('Give the website too, and this shows which towns it has a page for.'); if (site) try { property = await propertyFor(me); if (!property) notes.push(`Search Console is connected, but this login can’t see ${me}.`); else { log('Reading Search Console'); const names = [...every].sort((a, b) => b.businesses - a.businesses).map((x) => x.town), brand = brandOf(me, names, t), [s, p] = await Promise.all([searchRows(property, { dimensions: ['query'], days, max: 50000 }), searchRows(property, { dimensions: ['query', 'page'], days, max: 50000 })]); found = { from: s.startDate, to: s.endDate, map: searchesFor(names, s.rows, p.rows, brand) }; if (brand) notes.push('Searches for the business by name are left out of the town counts.'); notes.push('Google leaves rare searches out of Search Console, so a zero can still mean a few people. These counts are only for searches that name the town. “Near me” searches aren’t in them.'); } } catch (e) { notes.push(e instanceof Setup ? e.message : `Search Console didn’t answer (${e.message}), so its numbers are missing.`); }
  const rows = towns.map((x) => { const here = all.kept.filter((r) => r.town.trim().toLowerCase() === x.town.toLowerCase()), k = x.town.toLowerCase(), o = { ...x, km: Math.round(away(base, x) * 10) / 10, rivals: here.length, rivalsWithin5km: all.kept.filter((r) => away(x, r) <= 5).length, page: mine ? mine.towns.get(k) ?? (word(x.town).test(home.says) ? '/' : null) ?? (word(x.town).test(mine.text) ? 'mentioned' : null) : undefined, google: found?.map.get(x.town) }; const [order, say] = next(o, { site: !!site, search: !!found, left: web?.left, least: Math.max(5, Math.round(days / 3)) }); return { ...o, order, next: say }; })
    .sort((a, b) => a.order - b.order || (b.google?.impressions ?? 0) - (a.google?.impressions ?? 0) || b.businesses - a.businesses);
  return { trade: t.label, near: base.label, km, website: me || null, searchConsole: found ? { property, from: found.from, to: found.to } : null, mapRelease: got.release, rivals: all.kept.length, leftOut: all.out, towns: rows, smallTowns: small, notes, rivalSites: all.kept.filter((r) => r.site).slice(0, 25).map((r) => ({ name: r.name, site: r.site, town: r.town, km: Math.round(r.km * 10) / 10 })) };
}
