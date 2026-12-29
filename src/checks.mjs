// Everything the tool looks for. fix = it's wrong. check = it may be fine, and a person has to look.
import { key } from './crawl.mjs';
import { digits, usable, noAreaCode, inText, madeUp, slip, nice } from './phones.mjs';

const slug = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), says = (text, name) => new RegExp(`(?<![\\w-])${esc(name).replace(/[\s-]+/g, '[\\s-]+')}(?![\\w-])`, 'i').test(text);
const path = (u) => { const p = new URL(u).pathname; try { return decodeURI(p); } catch { return p; } }, plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const OTHER = /(^|[/-])(about|contact|privacy|terms|conditions|policy|blog|news|articles?|posts?|faqs?|gallery|projects?|portfolio|testimonials?|reviews?|careers?|jobs|team|thank|quote|book|booking|sitemap|login|search|shop|products?|specials|offers|disclaimer|cookies?|index|home|areas?|locations?|suburbs?|services|guides?|tips|resources|case-stud\w+|pricing|prices)([/-]|$)/i;
const AREA_DIR = /\/(?:service-)?(?:areas?|areas-we-serve|areas-we-service|service-areas?|locations?|suburbs?|towns?|regions?|cities)\/(?:[^/]+\/)*([^/]+?)(?:\.html?)?\/?$/i;
// Words that are never a town by themselves, so “Specialists in Blocked Drains” isn't read as a place
const NOT_TOWN = /\b(drains?|hot water|water|plumb\w*|electric\w*|roof\w*|gas|repairs?|services?|install\w*|clean\w*|dent(al|ist\w*)|implants?|care|emergenc\w+|commercial|residential|domestic|industrial|homes?|houses?|buildings?|construction|renovations?|extensions?|kitchens?|bathrooms?|leaks?|pipes?|gutters?|solar|batter(y|ies)|lighting|switchboards?|air|heating|cooling|pests?|termites?|locks?|landscap\w*|paving|paint\w*|physio\w*|pain|injur\w+|training|fitness|classes|law|property|insurance|management|designs?|quality|business\w*|local|seo|marketing|removals?|trees?|concret\w*|fenc\w+|garages?|doors?|windows?|carpets?|cars?|vehicles?|child(ren)?|kids|women|men|seniors?|near me|cost|prices?|tools?|jobs?|reviews?|supplies|systems?|minutes|hours|australia|new zealand|nsw|vic|qld|google|chatgpt|your|our)\b/i;
const TRADE_WORD = /^(plumbing|electrical|roofing|pest-control|dental|physiotherapy|painting|landscaping|gym|[a-z]+(?:bers?|ians?|ders?|fers?|ters?|pers?|ners?|ists?|smiths?|physios?))$/;
const tail = (p) => slug(path(p.url).replace(/\/(index\.\w+)?$/, '').split('/').pop().replace(/\.html?$/, ''));
const nodes = (x, out = []) => { if (Array.isArray(x)) x.forEach((y) => nodes(y, out)); else if (x && typeof x === 'object') { if (x['@type']) out.push(x); Object.values(x).forEach((y) => typeof y === 'object' && nodes(y, out)); } return out; };

/** Which pages are about a town, and which are about a service. The owner's own lists win over our guess. */
// A blog post's address reads like a sentence, so it isn't a page for a job
const post = (p) => tail(p).split('-').length > 7;
export function sort(pages, { towns = [], services = [], known = [] } = {}) {
  const names = new Map([...known, ...towns].map((t) => [slug(t), t]));
  if (!towns.length) for (const p of pages) {
    const last = tail(p);
    for (const t of [p.h1, p.title]) for (const m of t.matchAll(/\b(?:in|near|around|servicing|serving)\s+((?:the\s+)?[A-Z][\w'’]+(?:[ -](?:[A-Z][\w'’]+|on|and|the|of)){0,3})/g)) { if (NOT_TOWN.test(m[1])) continue; const w = m[1].replace(/^the\s+/i, '').split(/\s+/); while (w.length) { const n = w.join(' '), k = slug(n); if (k.length > 2 && !NOT_TOWN.test(n) && last && (`-${last}-`).includes(`-${k}-`)) { names.set(k, n); break; } w.pop(); } }
    const m = path(p.url).match(AREA_DIR); if (m && p.h1 && !/^(index|areas?|locations?|page-\d+)$/i.test(m[1])) { const n = m[1].split('-').map((x) => x[0]?.toUpperCase() + x.slice(1)).join(' '); if (says(p.h1, n) && !NOT_TOWN.test(n)) names.set(slug(n), n); }
  }
  // “Plumber Maitland” and “Plumber Cessnock”: two or more pages built the same way
  if (!towns.length) { const like = new Map(); for (const p of pages) { const w = tail(p).split('-'); for (let i = 1; i < w.length && i < 4; i++) for (const [t, rest] of [[w.slice(0, i), w.slice(i)], [w.slice(-i), w.slice(0, -i)]]) { if (!TRADE_WORD.test(t.join('-')) || rest.length > 3) continue; const m = p.h1.match(new RegExp(`\\b${rest.join('[\\s-]+')}\\b`, 'i'))?.[0]; if (m && /^[A-Z]/.test(m) && !NOT_TOWN.test(m) && !OTHER.test(rest.join('-'))) { const k = t.join('-'); if (!like.has(k)) like.set(k, new Map()); like.get(k).set(slug(m), m); } } } for (const g of like.values()) if (g.size > 1) for (const [k, n] of g) names.set(k, n); }
  const home = pages[0], areas = [], jobs = [];
  for (const p of pages) {
    if (p === home || /\/(blog|news|articles?|posts?|guides?)\/|\/\d{4}\/\d\d\//i.test(path(p.url))) continue; const u = slug(path(p.url)), last = tail(p);
    const hit = [...names].filter(([k]) => `-${last}-`.includes(`-${k}-`)).sort((a, b) => b[0].length - a[0].length)[0];
    // A town page says the town in its heading or title too, so a news story about a town isn't counted
    if (hit && says(`${p.h1} ${p.title}`, hit[1]) && !/\/(blog|news|articles?|posts?)\/|\/\d{4}\/\d\d\//i.test(path(p.url))) { areas.push({ page: p, town: hit[1] }); continue; }
    if (services.length) { const s = services.find((x) => `-${u}-`.includes(`-${slug(x)}-`)); if (s) jobs.push({ page: p, name: s }); }
  }
  // “/teeth-whitening-newcastle” is a service page, even if every service page has the same town on it
  if (!towns.length) for (const [t, g] of Map.groupBy(areas, (a) => a.town)) if (g.length > 1) { const spare = (a) => tail(a.page).replace(slug(t), '').split('-').filter((w) => w && !/^(in|near|the)$/.test(w)), keep = g.filter((a) => { const w = spare(a); return !w.length || TRADE_WORD.test(w.join('-')); }); for (const a of g) if (!keep.includes(a)) { areas.splice(areas.indexOf(a), 1); if (!services.length && !post(a.page)) jobs.push({ page: a.page, name: spare(a).join(' ').replace(/^./, (c) => c.toUpperCase()) || a.page.h1 }); } }
  if (!services.length) {
    const rest = pages.filter((p) => p !== home && !post(p) && !areas.some((a) => a.page === p) && !jobs.some((j) => j.page === p) && p.h1), inDir = rest.filter((p) => /\/(our-)?services?\/[^/]/i.test(path(p.url)));
    const short = (p) => [...(home?.links ?? []).filter((l) => l.url.replace(/\/$/, '') === p.url.replace(/\/$/, '')).map((l) => l.text), p.h1, p.title.split(/\s[|\u2013\u2014-]\s/)[0]].filter((t) => t && t.length > 2 && !/^(read|learn|find out|see|view|click|more)\b/i.test(t)).sort((a, b) => a.length - b.length)[0]?.slice(0, 60) ?? path(p.url);
    const menu = new Set((home?.links ?? []).filter((l) => l.menu || inDir.length === 0).map((l) => l.url.replace(/\/$/, '')));
    for (const p of inDir.length > 1 ? inDir : rest.filter((p) => !OTHER.test(path(p.url).replace(/\.html?$/i, '')) && menu.has(p.url.replace(/\/$/, '')) && path(p.url).split('/').filter(Boolean).length < 3)) jobs.push({ page: p, name: short(p) });
  }
  return { areas, jobs, towns: [...new Set(areas.map((a) => a.town))] };
}

const shingles = (t) => { const w = t.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [], s = new Set(); for (let i = 0; i + 4 <= w.length; i++) s.add(w.slice(i, i + 4).join(' ')); return s; };

export function check(site, opts = {}) {
  const { pages, dead } = site, country = opts.country ?? 'AU', out = [], add = (level, group, title, detail, how, where = []) => out.push({ level, group, title, detail, how, pages: [...new Set(where)].map(path) });
  const all = pages.map((p) => p.text).join('\n'), { areas, jobs, towns } = sort(pages, opts);
  const empty = pages.filter((p) => p.words < 40 && p.scripts > 2); if (empty.length) add('check', 'Reading', `${plural(empty.length, 'page')} looked almost empty`, 'The words may only turn up after scripts run, and this tool doesn’t run scripts.', 'Read the rest of this report as a part answer. Open these pages with scripts off and see what’s left.', empty.map((p) => p.url));

  // 1. Can people get through?
  const tel = new Map(), mail = new Map(), shown = new Map(), dialled = new Set(), note = (m, k, v, u) => { if (!m.has(k)) m.set(k, { ...v, pages: new Set() }); m.get(k).pages.add(u); };
  for (const p of pages) {
    for (const t of p.tels) { const d = digits(t.dial, country); dialled.add(d); note(tel, `${t.dial}|${inText(t.shown, country).map((x) => x.d)}`, { ...t, d }, p.url); }
    for (const x of p.mails) note(mail, x.to, x, p.url);
    for (const [i,b] of p.blocks.entries()) {
      if (p.blocks.slice(Math.max(0,i-3),i+1).some(x=>/^example\b/i.test(x.text.trim()))) continue;
      for (const n of inText(b.text, country)) note(shown, n.d, {}, p.url);
    }
  }
  for (const t of tel.values()) {
    const seen = inText(t.shown, country).map((x) => x.d), where = [...t.pages], says = t.shown ? `“${t.shown.slice(0, 60)}”` : 'A button with no words';
    if (!t.d) add('fix', 'Getting through', 'A phone button with no number in it', `${says} dials nothing.`, 'Put the number in the link.', where);
    else if (madeUp(t.d)) add('fix', 'Getting through', 'A phone button still has a sample number', `${says} dials ${t.dial}.`, 'Put the real number in the link.', where);
    else if (seen.length && !seen.includes(t.d)) slip(seen[0], t.d) ? add('fix', 'Getting through', 'A phone button dials the wrong number', `It shows ${nice(seen[0])} and dials ${nice(t.d)}. That looks like a typing slip.`, `Change the link to ${nice(seen[0])}, then tap it on a phone.`, where)
      : noAreaCode(t.d, country) && seen[0].endsWith(t.d) ? add('fix', 'Getting through', 'A phone button leaves off the area code', `It shows ${nice(seen[0])} and dials ${t.d}. That can fail from a mobile or another state.`, 'Put the whole number in the link.', where)
      : add('check', 'Getting through', 'A phone button dials a different number from the one it shows', `It shows ${nice(seen[0])} and dials ${nice(t.d)}.`, 'If that’s call tracking, leave it. If you don’t know the number, ring it.', where);
    else if (/^\s*\+?61\s*0/.test(t.dial.replace(/%20/g, ' '))) add('check', 'Getting through', 'A phone button has an extra 0 after +61', `${says} dials ${t.dial}. Some phones will say the number isn’t valid.`, 'Take out the 0 after +61.', where);
    else if (noAreaCode(t.d, country)) add('fix', 'Getting through', 'A phone button leaves off the area code', `${says} dials ${t.d}. That can fail from a mobile or another state.`, 'Put the whole number in the link.', where);
    else if (!usable(t.d, country)) add('check', 'Getting through', 'A phone button dials something that doesn’t look like a phone number', `${says} dials ${t.dial}.`, 'Tap it on a phone and see what comes up.', where);
  }
  for (const m of mail.values()) {
    let to = m.to; try { to = decodeURIComponent(to); } catch { /* use it as it is */ } to = to.trim();
    if (/^(your|you|my)[-_.]?(name|e?mail)@|@(example|domain|yourdomain|yoursite|yourcompany|mysite|website|company|email)\.|@sentry|@wixpress/i.test(to)) add('fix', 'Getting through', 'An email link still has the template’s address', `It writes to ${to}.`, 'Put your own address in the link.', [...m.pages]);
    else if (to && !/^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}([,;].+)?$/i.test(to)) add('fix', 'Getting through', 'An email link that won’t work', `It writes to “${to.slice(0, 60)}”.`, 'Put a full email address in the link.', [...m.pages]);
    const w = m.shown.match(/[\w.+-]+@[\w-]+\.[\w.-]+\w/)?.[0]; if (w && to && w.toLowerCase() !== to.toLowerCase().split(/[,;]/)[0]) add('fix', 'Getting through', 'An email link shows one address and writes to another', `It shows ${w} and writes to ${to}.`, 'Make the two match.', [...m.pages]);
  }
  const never = [...shown].filter(([d]) => !dialled.has(d)); if (shown.size && !tel.size) add('fix', 'Getting through', 'No phone number on the website can be tapped', `It shows ${[...shown.keys()].slice(0, 3).map(nice).join(', ')}, but none of them is a link.`, 'Make the number a tel: link on every page.', [...new Set(never.flatMap(([, v]) => [...v.pages]))]);
  const numbers = [...shown].map(([d, v]) => ({ d, pages: v.pages })).sort((a, b) => b.pages.size - a.pages.size);
  if (numbers.length > 1) add('check', 'Getting through', `The website shows ${numbers.length} different phone numbers`, numbers.slice(0, 8).map((n) => `${nice(n.d)} on ${plural(n.pages.size, 'page')}`).join('. ') + '.', 'Ring each one. If a number is old, take it off.', numbers.slice(1).flatMap((n) => [...n.pages]));

  // 2. Do the facts agree?
  const biz = pages.flatMap((p) => nodes(p.ld).map((n) => ({ n, u: p.url }))), kinds = new Map();
  for (const { n, u } of biz) {
    const isBiz = n.telephone || n.openingHours || n.openingHoursSpecification || (n.address && n.name);
    if (n.telephone && typeof n.telephone === 'string') { const d = digits(n.telephone, country); if (d && !shown.has(d) && !dialled.has(d)) note(kinds, `tel ${d}`, { d }, u); }
    if (isBiz) for (const t of [n['@type']].flat()) if (typeof t === 'string') note(kinds, `type ${t}`, { t: t.replace(/^.*\//, '') }, u);
  }
  for (const v of kinds.values()) {
    if (v.d) add('check', 'Facts that clash', 'The hidden business details have a phone number nobody can see', `They say ${nice(v.d)}. That number isn’t shown anywhere on the pages we read.`, 'If it’s old, change it to the number you use now.', [...v.pages]);
    else if (!/^(LocalBusiness|ProfessionalService|HomeAndConstructionBusiness|HVACBusiness|GeneralContractor|Organization|Corporation|Person|Place|MedicalBusiness|HealthAndBeautyBusiness|Store|AutomotiveBusiness|EmergencyService|LegalService|FinancialService|ContactPoint|PostalAddress|WebSite|OnlineBusiness|FoodEstablishment|SportsActivityLocation|ExerciseGym|HealthClub|LodgingBusiness|MedicalClinic|Physician|Attorney|DaySpa|MovingCompany|RoofingContractor|HousePainter|Locksmith)$/.test(v.t)) { const stem = v.t.split(/(?=[A-Z])/)[0].toLowerCase().slice(0, 4); if (!all.toLowerCase().includes(stem)) add('check', 'Facts that clash', `The hidden business details call this a ${v.t}`, `The word doesn’t come up once in ${plural(pages.length, 'page')}. It may be left over from a template.`, 'If it’s wrong, change the type to the closest match on schema.org.', [...v.pages]); }
  }
  const round = [], set = [];
  for (const p of pages) for (const b of p.blocks) { const a = b.text.match(/\b(?:open|available|call|service|emergency|hours?)?[^.!?]{0,20}\b(24\s?\/\s?7|24[\s-]hours?,?\s(?:a day|7 days|seven days)|open 24[\s-]hours)/i), h = b.text.match(/(?:mon|tue|wed|thu|fri|sat|sun|week|hours?)\w*[^.!?]{0,40}?\b\d{1,2}(?:[:.]\d\d)?\s?[ap]\.?m\.?\s?(?:-|\u2013|\u2014|to|until)\s?\d{1,2}(?:[:.]\d\d)?\s?[ap]\.?m\.?|\d{1,2}(?:[:.]\d\d)?\s?[ap]\.?m\.?\s?(?:-|\u2013|\u2014|to|until)\s?\d{1,2}(?:[:.]\d\d)?\s?[ap]\.?m\.?[^.!?]{0,25}(?:mon|tue|wed|thu|fri|sat|sun|week)\w*/i); if (a) round.push({ t: a[0].trim(), u: p.url }); if (h) set.push({ t: h[0].trim(), u: p.url }); }
  if (round.length && set.length) add('check', 'Facts that clash', 'It says 24 hours in one place and set hours in another', `“${round[0].t}” on ${path(round[0].u)}, and “${set[0].t}” on ${path(set[0].u)}.`, 'If you answer the phone at 2 am, say so beside your normal hours. If you don’t, take 24 hours off.', [...round, ...set].map((x) => x.u));
  const span = new Map(); for (const s of set) { const k = (s.t.match(/\d{1,2}(?:[:.]\d\d)?\s?[ap]/gi) ?? []).map((x) => x.replace(/\s/g, '').replace(/[:.]00/, '').toLowerCase()).slice(0, 2).join('-'), day = /weekdays/i.test(s.t) ? 'mon,fri' : (s.t.toLowerCase().match(/mon|tue|wed|thu|fri|sat|sun/g) ?? []).join(); if (!span.has(day)) span.set(day, new Map()); note(span.get(day), k, { t: s.t }, s.u); }
  for (const same of span.values()) if (same.size > 1) add('check', 'Facts that clash', 'The opening hours aren’t the same everywhere', [...same.values()].slice(0, 4).map((v) => `“${v.t}” on ${path([...v.pages][0])}`).join('. ') + '.', 'Pick one set and use it everywhere, your Google profile too.', [...same.values()].flatMap((v) => [...v.pages]));
  for (const p of pages) { const m = p.text.match(/lorem ipsum[^.]{0,40}|\b(?:your company name here|your (?:company|business) name goes here|insert (?:your )?(?:text|content|name|logo|image|heading)[^.]{0,12} here|add your text here|click edit (?:button )?to change this text|this is a sample page)\b/i); if (m) add('fix', 'Facts that clash', 'Sample words left on the page', `“${tidyQuote(m[0])}”`, 'Swap them for your own, or delete them.', [p.url]); }

  // 3. Town pages
  const off = pages.filter((p) => !areas.some((a) => a.page === p)), common = new Map(); for (const p of off) for (const t of new Set(p.blocks.map((b) => b.text))) common.set(t, (common.get(t) ?? 0) + 1);
  const mask = new RegExp(`(?<![\\w-])(${towns.map((t) => esc(t).replace(/[\s-]+/g, '[\\s-]+')).sort((a, b) => b.length - a.length).join('|') || '(?!)'})(?![\\w-])`, 'gi');
  const own = areas.map((a) => { const blocks = a.page.blocks.filter((b) => !b.menu && !((common.get(b.text) ?? 0) > 1 && common.get(b.text) >= off.length / 2)); return { ...a, blocks, set: shingles(blocks.map((b) => b.text.replace(mask, 'TOWN')).join(' . ')) }; });
  const near = [], group = own.map((_, i) => i), top = (i) => (group[i] === i ? i : top(group[i])); let most = 0;
  for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) { const [a, b] = [own[i], own[j]]; if (a.town === b.town || Math.min(a.set.size, b.set.size) < 15) continue; let n = 0; for (const s of a.set) if (b.set.has(s)) n++; const same = n / Math.max(a.set.size, b.set.size); most = Math.max(most, same); if (same >= .75) { near.push(same); group[top(j)] = top(i); } }
  const sets = Map.groupBy(own.map((_, i) => i), top); for (const g of sets.values()) if (g.length > 1) add('fix', 'Town pages', `${g.length} town pages are nearly the same page`, `${g.map((i) => own[i].town).join(', ')}. Take the town names out and at least three quarters of the words match.`, 'Write about a real job in each town, what the houses are like there, or what goes wrong there. If there’s nothing to say about a town, put it on a neighbour’s page.', g.map((i) => own[i].page.url));
  for (const a of own) for (const b of a.blocks) { if (b.text.split(' ').length < 7 || b.tag.startsWith('h') || says(b.text, a.town)) continue; const wrong = towns.find((t) => t !== a.town && !says(a.town, t) && says(b.text, t) && towns.filter((x) => says(b.text, x)).length === 1 && own.some((o) => o.town === t && o.page !== a.page && o.blocks.some((x) => x.text === b.text)) && !off.some((p) => p.blocks.some((x) => x.text === b.text))); if (wrong) add('check', 'Town pages', `The ${a.town} page talks about ${wrong}`, `“${b.text.slice(0, 140)}${b.text.length > 140 ? '…' : ''}” It’s word for word on the ${wrong} page too.`, `If it’s a leftover from copying, write that line for ${a.town} or take it out.`, [a.page.url]); }

  // 4. Do service pages and town pages point to each other? Menu and footer links don't count.
  const to = (from, page) => from.links.some((l) => !l.menu && !l.hash && sameUrl(l.url, page.url)), grid = areas.map((a) => ({ town: a.town, path: path(a.page.url), cells: jobs.map((s) => ({ out: to(a.page, s.page), in: to(s.page, a.page) })) }));
  if (areas.length && jobs.length) {
    const noIn = areas.filter((a, i) => !grid[i].cells.some((c) => c.in)), noOut = areas.filter((a, i) => !grid[i].cells.some((c) => c.out));
    const spots = noIn.flatMap((a) => pages.filter((p) => p === pages[0] || jobs.some((s) => s.page === p)).flatMap((p) => p.blocks.filter((b) => !b.menu && !b.tag.startsWith('h') && b.text.split(' ').length > 6 && says(b.text, a.town) && !b.links.some((l) => sameUrl(l.url, a.page.url))).slice(0, 1).map((b) => ({ town: a.town, on: path(p.url), to: path(a.page.url), text: around(b.text, a.town), job: jobs.some((s) => s.page === p) }))).sort((x, y) => y.job - x.job).slice(0, 2));
    if (noIn.length) add('check', 'Links between pages', `${plural(noIn.length, 'town page')} with no link from any service page`, noIn.map((a) => a.town).join(', ') + '. Menu and footer links weren’t counted.', spots.length ? 'These sentences already name the town, so the link can go there: ' + spots.slice(0, 6).map((s) => `“${s.text}” on ${s.on} can link to ${s.to}`).join('; ') + '.' : 'On the service page you’d send someone in that town to, add a sentence about working there and link the town’s name.', noIn.map((a) => a.page.url));
    if (noOut.length) add('check', 'Links between pages', `${plural(noOut.length, 'town page')} that ${noOut.length === 1 ? 'doesn’t' : 'don’t'} link to any service page`, noOut.map((a) => a.town).join(', ') + '. Menu and footer links weren’t counted.', 'Name the jobs you do most in that town, and link each one to its page.', noOut.map((a) => a.page.url));
  }
  const linked = new Set(pages.flatMap((p) => p.links.filter((l) => !l.menu && !sameUrl(l.url, p.url)).map((l) => key(l.url)))), lost = pages.slice(1).filter((p) => !linked.has(key(p.url)) && !p.noindex && !/404|thank|not-found|^\/sitemap\/?$/i.test(path(p.url)));
  if (lost.length && !site.left) add('check', 'Links between pages', `${plural(lost.length, 'page')} with no link in the text we read`, site.folder ? 'They’re in the folder, but no other page links to them.' : 'Menu and footer links do not count.', 'Link to each one from a page people do read, or take it down.', lost.map((p) => p.url));
  for (const d of dead) add('fix', 'Links between pages', 'A link to a page that isn’t there', `${path(d.url)} is missing.`, 'Point the link at the right page, or take it off.', d.from);
  const titles = Map.groupBy(pages.filter((p) => p.title && !p.noindex), (p) => p.title.toLowerCase()); for (const g of titles.values()) if (g.length > 1) add('fix', 'Links between pages', `${g.length} pages have the same title`, `“${g[0].title}”`, 'Give each page a title that says what’s on that page.', g.map((p) => p.url));

  const forms = pages.filter((p) => p.form).map((p) => path(p.url));
  const byHand = [numbers[0] && `Ring ${nice(numbers[0].d)} from a mobile. Does the right person answer?`, forms.length && `Send yourself a message with the form on ${forms.slice(0, 3).join(' and ')}. Does it turn up?`, jobs.length && `Read the list of services: ${jobs.slice(0, 8).map((j) => j.name).join(', ')}. Do you still do all of them?`, 'Look at your Google profile. Are the phone number and hours the same as the website?'].filter(Boolean);
  const order = ['Getting through', 'Facts that clash', 'Town pages', 'Links between pages', 'Reading']; out.sort((a, b) => (a.level === b.level ? order.indexOf(a.group) - order.indexOf(b.group) : a.level === 'fix' ? -1 : 1));
  return { site: site.name, read: pages.length, left: site.left, stopped: site.stopped, findings: out, towns: areas.map((a) => ({ town: a.town, path: path(a.page.url) })), services: jobs.map((j) => ({ name: j.name, path: path(j.page.url) })), grid, phoneButtons: tel.size, byHand };
}
const sameUrl = (a, b) => key(a) === key(b), tidyQuote = (s) => s.trim().slice(0, 80);
const around = (t, town) => { const s = t.match(/[^.!?]+[.!?]*/g)?.find((x) => says(x, town))?.trim() ?? t; return s.length > 130 ? s.slice(0, 127) + '…' : s; };
