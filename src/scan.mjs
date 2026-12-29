import { randomUUID } from 'node:crypto';
import { readSite } from './crawl.mjs';
import { host } from './rivals.mjs';
import { identify, nearby, client, audit } from './analysis.mjs';
import { mapSearch, mapsKey, website } from './google.mjs';
import { deliver } from './deliver.mjs';

const plans = new Map();
export async function prepare(options, log=()=>{}) {
  const {site,km=30} = options;
  log('Checking the website');
  const web = await readSite(site,{max:4});
  const identity = await identify(web,options);
  const missing = ['business','trade','near'].filter(k=>!identity[k]);
  if (missing.length) return {identity,missing};
  let towns;
  try { towns = await nearby(identity.near,km); }
  catch(e) { return {identity,question:e.message}; }
  const plan = randomUUID();
  for (const [k,v] of plans) if (v.until<Date.now()) plans.delete(k);
  plans.set(plan,{site,identity,towns,km,until:Date.now()+1800000,preview:web,domain:host(web.name)});
  return {plan,identity,km,towns:towns.length,mapsKeySaved:!!await mapsKey(),
    usage:{freeIdSearchesAtMost:towns.length*3,nameOnlyCalls:0,enterpriseTextSearch:1,enterprisePlaceDetailsAtMost:5},
    cost:'Each Enterprise type has 1,000 free calls a month under standard global pricing. Remaining use is unknown. Up to US$0.135 before tax at first paid rates. Ask before running.'};
}

export async function ranks(state, id, notes, log, search=mapSearch) {
  const queue = [...state.towns], counts = new Map();
  await Promise.all(Array.from({length:3},async()=>{
    while (queue.length) {
      const t = queue.shift();
      log('Checking '+t.town);
      try {
        const results = await search(state.identity.trade,t.lat,t.lon,{pages:id?3:1});
        const at = results.findIndex(p=>p.id===id);
        t.rank = !results.length ? 'No results' : !id ? 'Unmatched' : at<0 ? 'Outside '+results.length : at+1;
        t.top = results.slice(0,3).map(p=>p.id);
        for (const place of new Set(t.top)) if (place && place!==id) counts.set(place,(counts.get(place)??0)+1);
      } catch { t.rank='Unavailable'; notes.push('Google Maps did not return a full result for '+t.town+'.'); }
    }
  }));
  return [...counts].sort((a,b)=>b[1]-a[1]);
}

export async function scan(options,log=()=>{},output=deliver) {
  if (!options.plan) return prepare(options,log);
  const state = plans.get(options.plan);
  if (!state || state.site!==options.site || state.until<Date.now()) throw Error('Request a fresh estimate for this site.');
  const {domain,identity,towns,km} = state, notes = [];
  if (!options.approved || !await mapsKey()) throw Error('Save the Maps key locally and approve the estimate first.');
  if (state.running) throw Error('Already running.');
  state.running = true;
  if (!state.matches) {
    try {
      const results = await mapSearch(identity.business,towns[0].lat,towns[0].lon,
        {radius:Math.min(50000,km*1000),fields:'places.id,places.websiteUri'});
      state.matches = results.filter(p=>p.websiteUri && host(p.websiteUri)===domain).map(p=>p.id);
    } catch(e) { notes.push('Profile lookup unavailable. '+e.message); state.matches=[]; }
  }
  if (state.matches.length>1 && !state.matches.includes(options.branch)) {
    state.running=false;
    return {plan:options.plan,question:'Which Google Maps profile is yours?',branches:state.matches.map(id=>({id,
      url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(identity.business)+'&query_place_id='+encodeURIComponent(id)}))};
  }
  plans.delete(options.plan);
  const id = state.matches.length>1 ? options.branch : state.matches[0];
  if (!id) notes.push('No verified website match on Google Maps. Your rank is unknown.');
  const names = towns.map(t=>t.town);
  const [counts,web] = await Promise.all([ranks(state,id,notes,log),readSite(state.site,{onPage:n=>log('Reading page '+n)}).catch(()=>{ notes.push('The full crawl failed. Only the first pages were available.'); return state.preview; })]);
  if (host(web.name)!==domain) throw Error('Website changed domain. Check the URL.');
  const own = audit(web,identity.trade,names);
  identity.services = [...new Set([...identity.services,...own.jobs.keys()])];
  const rivals = [], labels = new Map(), jobs = [];
  if (id) labels.set(id,'You');
  counts.forEach(([place],i)=>labels.set(place,'Listing '+(i+1)));
  const clientData = await client(web,identity,names,notes).catch(()=>{ notes.push('Search Console data unavailable.'); });
  const tasks=new Map();
  for (const [place,count] of counts.slice(0,5)) {
    const rival = {count,label:labels.get(place)};
    rivals.push(rival);
    try {
      const site = host(await website(place) || '');
      if (!site || site===domain) { notes.push(rival.label+' has no separate website to check.'); continue; }
      log('Checking '+site);
      if (!tasks.has(site)) tasks.set(site,readSite(site,{max:40}).catch(()=>null));
      rival.pending=tasks.get(site);
    } catch { notes.push(rival.label+' website could not be checked.'); }
  }
  for (const [i,rival] of rivals.entries()) {
    if (!rival.pending) continue;
    const place=counts[i][0];
    try {
      const other=await rival.pending;
      delete rival.pending;
      if(!other) throw Error('Site unavailable');
      rival.site=other.name;
      rival.info=audit(other,identity.trade,names);
      labels.set(place,other.name);
      for (const [job,path] of rival.info.jobs) if (!own.jobs.has(job)) jobs.push([job,other.name+path,web.pages[0].url]);
      if (other.left || other.incomplete) notes.push(other.name+' was only partly read.');
    } catch { notes.push(rival.label+' website could not be checked.'); }
  }
  if (counts.length>5) notes.push('Only the five listings seen most often were checked for websites. Other listings use the same number throughout.');
  if (web.left || web.incomplete) notes.push('Partial read of '+domain+'. Other pages may exist. '+web.stopped);
  for (const url of web.skipped??[]) notes.push('Could not read '+url);
  for (const t of towns) {
    t.page=own.towns.get(t.town.toLowerCase());
    t.listings=t.top?.map(id=>({id,label:labels.get(id)}));
    t.top3=t.top?.map(x=>labels.get(x)).join(', ')??'Unavailable';
    t.others=rivals.flatMap(r=>{
      const path=r.info?.towns.get(t.town.toLowerCase());
      return path?[r.site+path]:[];
    });
    t.gsc=clientData?.townData?.get(t.town);
    t.gap=t.page?'Covered':t.others.length?'Check local coverage':'No matching page seen';
    if (!t.page && t.gsc?.impressions>=30) t.gap='Review '+(t.gsc.pageGoogleShows||'/')+' for local details';
  }
  return output({identity,domain,km,own,rivals,jobs,towns,notes,clientData,options});
}
