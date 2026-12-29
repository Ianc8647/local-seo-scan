import { towns, spot, read } from './rivals.mjs';
import { trade, TRADES } from './trades.mjs';
import { check } from './checks.mjs';
import { searchesFor, brandOf } from './area.mjs';
import * as google from './google.mjs';

const clean = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains = (s,n) => (' '+clean(s)+' ').includes(' '+clean(n)+' ');
const states = ['ACT','NSW','NT','QLD','SA','TAS','VIC','WA'];
function entities(page) {
  return page.ld.flatMap(x => x?.['@graph'] ?? x).flat().filter(x => x && typeof x.name === 'string' &&
    (x.telephone || x.address || /business|organization|plumber|dentist|website/i.test(x['@type'])));
}

export async function identify(web, options = {}) {
  const p = web.pages[0], nodes = web.pages.flatMap(entities);
  const org = nodes.find(n => n.address?.addressLocality) ?? nodes.find(n=>n.telephone) ?? nodes[0];
  const address = org?.address, title = p.title.split(/\s+[|–-]\s+/);
  const business = options.business || org?.name || p.siteName || title.find(x =>
    x.length < 70 && clean(x).replaceAll(' ','') === web.name.replace(/^www\./,'').split('.')[0]);
  const text = [org?.['@type'],business,p.h1,p.title,p.description].join(' ');
  const score = Object.entries(TRADES).map(([job,t])=>[job,[p.h1,p.title,business,text].filter(s=>s && t.name.test(s)).length]).sort((a,b)=>b[1]-a[1]);
  const job = options.trade || (score[0][1] > score[1][1] ? score[0][0] : /\bSEO\b/i.test(text) ? 'SEO agency' : undefined);
  const phone = org?.telephone || p.tels[0]?.dial;
  let near = options.near;
  const cities = await towns();
  if (!near && address?.addressLocality) near = [address.addressLocality,address.addressRegion || address.addressCountry?.name || address.addressCountry].filter(Boolean).join(', ');
  if (!near) {
    const body = web.pages.flatMap(x=>x.text.split('\n')).filter(l=>!/\b(?:up to|between|through to|from .+ to|across|serving|servicing)\b/i.test(l)).join('\n');
    const au = /\.au$/i.test(web.name) || /^\+61/.test(phone) || /\b(NSW|VIC|QLD|TAS|ACT|WA|NT|SA)\s+\d{4}\b/.test(body);
    const places = cities.filter(c=>c.country==='AU' && c.name.length>2).sort((a,b)=>b.name.length-a.name.length);
    const lines=body.split('\n').filter(l=>/\b(NSW|VIC|ACT|TAS|WA|SA|NT|QLD)\b/.test(l));
    const addr = au && places.find(c=>lines.some(l=>contains(l,c.name+' '+states[+c.adminCode-1])));
    const matches = places.filter(c=>contains(p.h1+' '+p.title,c.name));
    const hit = addr || (matches.length && matches.every(c=>contains(matches[0].name,c.name)) && matches[0]);
    if (hit) near = hit.name + (addr ? ', '+states[+hit.adminCode-1] : au ? ', AU' : '');
  }
  const services = job ? trade(job).jobs.filter(j=>j.re.test(web.pages.map(x=>x.text).join(' '))).map(j=>j.name) : [];
  return { business, trade:job, near, services, phone };
}

export async function nearby(near, km) {
  if (!(km>0 && km<=100)) throw Error('Choose a radius up to 100 km.');
  const base = await spot(near,()=>{});
  const rows = new Map();
  for (const c of await towns()) {
    if (!c.name) continue;
    const distance = Math.hypot((c.lon-base.lon)*111.32*Math.cos(base.lat*Math.PI/180),(c.lat-base.lat)*110.57);
    if (distance<=km && (!rows.has(c.name) || distance<rows.get(c.name).distance))
      rows.set(c.name,{town:c.name,lat:c.lat,lon:c.lon,distance});
  }
  if (!rows.size) throw Error('No town centres found. Check the location.');
  return [...rows.values()].sort((a,b)=>a.distance-b.distance);
}

export function audit(web, job, names) {
  const t = trade(job), info = read(web,t,names), home = web.pages[0];
  const sorted = [...new Set([...names,...info.names.values()])].sort((a,b)=>b.length-a.length);
  function mentions(s) {
    let rest = ' '+clean(s)+' ';
    return sorted.filter(n=>{
      const part = ' '+clean(n)+' ';
      if (!rest.includes(part)) return false;
      rest = rest.replaceAll(part,' ');
      return true;
    });
  }
  for (const n of mentions(home.title+' | '+home.h1)) if (!info.towns.has(n.toLowerCase()))
    info.towns.set(n.toLowerCase(),new URL(home.url).pathname);
  const report = check(web,{known:names});
  const faults = report.findings;
  for (const p of web.pages) for (const link of p.tels) {
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(link.shown))
      add('An email address starts a phone call','Use a mail link for the email address.',[p.url],link.shown+' dials '+link.dial,'fix');
  }

  function add(title,how,pages,detail='',level='check') {
    faults.push({title,how,pages,detail,level});
  }
  if (!web.lists?.length) add('No readable sitemap found','Check the sitemap address in robots.txt.',[home.url]);
  for (const [url,why] of web.issues??[]) add('Sitemap could not be read','Check the file and its address.',[url],why);
  for (const d of web.deadListed??[]) add('Dead page in the sitemap','Remove or replace this address.',[d.url,...web.lists],'The page returned 404 or 410.','fix');
  if (web.lists?.length && !web.incomplete) {
    const missing = web.pages.filter(p=>!p.noindex && !web.listed.has(p.key));
    if (missing.length) add('Pages outside the sitemap','Include these if they should appear in search.',missing.map(p=>p.url));
  }
  const pages = web.pages.filter(p=>!p.noindex);
  const addresses = new Map();
  for (const p of pages) for (const org of entities(p)) {
    const address = org.address?.streetAddress;
    if (address && typeof address==='string') addresses.set(clean(address),p.url);
  }
  if (addresses.size>1) add('Different street addresses in business details','Check whether these are separate branches or an old address.',[...addresses.values()]);

  for (const group of Map.groupBy(pages.filter(p=>p.description),p=>clean(p.description)).values())
    if (group.length>1) add('Repeated description','Describe what each page offers.',group.map(p=>p.url));
  for (const p of pages) {
    const path = new URL(p.url).pathname;
    const area = [...info.towns].filter(([,v])=>v===path).map(([n])=>n);
    const service = [...info.jobs].find(([,v])=>v===path)?.[0];
    const problems = [];
    for (const [field,limit] of [['title',60],['description',160]]) {
      const s = p[field];
      if (!s) problems.push('Missing '+field);
      else {
        if (s.length>limit) problems.push(field+' has '+s.length+' characters and may be cut short');
        if (area.length && !mentions(s).some(n=>area.includes(n.toLowerCase()))) problems.push(field+' leaves out the town');
        if ((area.length || service || p===home) && !t.name.test(s) && !t.jobs.some(j=>j.re.test(s))) problems.push(field+' may leave out the service');
      }
    }
    const headings = p.blocks.filter(b=>b.tag==='h1');
    if (headings.length!==1) problems.push(headings.length+' main headings');
    if (problems.length) add('Check the page wording','Use a clear heading and a short, specific search preview.',[p.url],problems.join('. '));
  }
  return { ...info, faults, grid:report.grid, services:report.services };
}

export async function client(web, identity, names, notes) {
  if (!await google.creds()) { notes.push('Search Console is not connected.'); return; }
  const attempt = async (label,fn) => { try { return await fn(); } catch { notes.push(label+' could not be read.'); } };
  let prop;
  try { prop=await google.propertyFor(web.name); }
  catch (err) {
    notes.push(/not been used|disabled/i.test(err.message)?'Search Console API is off for this sign-in.':'Search Console did not respond. Check the sign-in.');
    return;
  }
  if (!prop) { notes.push('No matching Search Console property available.'); return; }
  const now = google.dates(90), before = {startDate:google.dates(180).startDate,endDate:google.dates(93).startDate};
  const query = (dimensions,period)=>attempt('Search Console '+(dimensions.join(' and ')||'totals')+' from '+period.startDate,
    ()=>google.searchRows(prop,{dimensions,...period,max:50000}));
  const [a,b,q,old,pairs,maps] = await Promise.all([query([],now),query([],before),query(['query'],now),query(['query'],before),
    query(['query','page'],now),attempt('Submitted sitemaps',()=>google.sitemaps(prop))]);
  const rows = [], indexed = [];
  for (const p of web.pages.slice(0,10)) indexed.push([p.url,await attempt(p.url,()=>google.inspect(prop,p.url)) ?? 'Unknown']);
  const brand = brandOf(web.name.replace(/^www\./,''),names,trade(identity.trade));
  const skip = s=>brand?.(s) || contains(s,identity.business);
  const townData = q && searchesFor(names,q.rows,pairs?.rows,skip);
  const groups = Map.groupBy(pairs?.rows??[],r=>r.query);
  const seen = new Set(q?.rows.map(r=>r.query));
  for (const r of q?.rows??[]) {
    const urls = (groups.get(r.query)??[]).map(p=>p.page);
    if (r.position>=4 && r.position<=20) rows.push(['Position '+r.position,r.query,r.impressions,urls.join(' ')||'Page unavailable']);
    if (urls.length>1) rows.push(['Several pages shown',r.query,r.impressions,urls.join(' ')]);
  }
  if (q) for (const r of old?.rows??[]) if (!seen.has(r.query)) rows.push(['No longer reported',r.query,r.impressions,'Previous period only']);
  notes.push('Search Console hides rare searches. A zero or a missing query does not prove there were no searches. Query lists use up to 50,000 rows. Only the first ten pages were checked for indexing.');
  return {townData,rows,indexed,totals:[a,b].filter(Boolean).map(x=>[x.startDate,x.endDate,x.rows[0]?.clicks??'Unknown',x.rows[0]?.impressions??'Unknown',x.rows[0]?.position??'Unknown']),
    maps:maps?.sitemap?.map(m=>[m.path,m.isPending?'Pending':m.lastDownloaded||'No download shown',m.errors??'Unknown',m.warnings??'Unknown'])??[]};
}
