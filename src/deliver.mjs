import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const escape = s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cell = value=>'"'+String(value??'').replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"';
const css = 'a,summary{color:#096554}summary,nav{padding:14px 0;cursor:pointer}section{margin:20px 0;padding:16px;border:1px solid #bfcfcf}section p{margin:6px 0}html{scroll-padding:10px}div[id]{height:1px} .plot{overflow:auto} @media screen and (max-width:700px){.plot svg{min-width:680px}nav a{line-height:2.4}}@media print{nav,details{display:none}}body{max-width:1120px;margin:auto;padding:4vw;color:#182e39;font:16px/1.5 system-ui}header{display:flex;align-items:center;gap:1rem}img{max-width:155px;max-height:56px}h1,h2{line-height:1.18;letter-spacing:-.03em}h1{overflow-wrap:anywhere;font-size:clamp(2rem,5vw,3.6rem);margin:.5em 0}h2{margin-top:2em;border-top:2px solid #183848;padding-top:.7em}strong{color:#096554}aside{padding:1rem 1.4rem;background:#eaf6f1;border-left:4px solid #087a66;font-size:1.18rem}svg{display:block;max-width:760px;margin:auto;width:100%}table{table-layout:fixed;width:100%;border-collapse:collapse;font-size:.9rem}td,th{text-align:left;vertical-align:top;padding:.65rem;overflow-wrap:anywhere;border-bottom:1px solid #ccdadc}.towns th:first-child{width:5%}.towns th:nth-child(3){width:10%}.towns th:nth-child(4){width:23%}th{background:#183848;color:white}tr:nth-child(even){background:#f3f7f8}small{color:#425b64}p,li,aside{overflow-wrap:anywhere}@media screen and (max-width:700px){table,tbody{display:block}thead{display:none}tr,td{display:block}tr{padding:8px;border-top:2px solid #183848}td:before{content:attr(data-label);display:block;font-weight:bold;color:#096554}}@media print{@page{margin:12mm}body{padding:0;font-size:10pt}table{font-size:8pt}th{color:#172d38;background:white}td,th{padding:4px}h2,h1{break-after:avoid}tr,svg,aside{break-inside:avoid}svg{max-height:105mm}*{print-color-adjust:exact}}';

function map(towns) {
  const lat = towns.map(t=>t.lat), lon = towns.map(t=>t.lon);
  const west=Math.min(...lon), north=Math.max(...lat), ratio=Math.cos(lat[0]*Math.PI/180);
  const width=(Math.max(...lon)-west)*ratio, height=north-Math.min(...lat);
  const zoom=towns.length>200?2:1;
  const scale=Math.min(640/(width||1e-6),440/(height||1e-6))*zoom;
  const used=[];
  const points=towns.map((t,i)=>{
    const x=360*zoom+((t.lon-west)*ratio-width/2)*scale, y=260*zoom+(north-t.lat-height/2)*scale;
    let a=x,b=y;
    for (let k=1;k<1600 && used.some(([u,v])=>Math.hypot(a-u,b-v)<25);k++) {
      a=Math.min(720*zoom-16,Math.max(16,x+4*Math.sqrt(k)*Math.cos(k*2.4)));
      b=Math.min(520*zoom-16,Math.max(16,y+4*Math.sqrt(k)*Math.sin(k*2.4)));
    }
    used.push([a,b]);
    const fill=i===0?'#a54d1a':'#195d69';
    return '<g><title>'+escape(t.town)+'</title><path stroke="#65838a" d="M'+x+' '+y+' L'+a+' '+b+'"/><circle cx="'+a+'" cy="'+b+'" r="12" fill="'+fill+'"/><text x="'+a+'" y="'+(b+4)+'" text-anchor="middle" font-size="11" fill="white">'+(i+1)+'</text></g>';
  });
  return '<svg role="img" aria-label="Town centres, north up" viewBox="0 0 '+720*zoom+' '+520*zoom+'"  style="background:#edf4f5;max-width:'+760*zoom+'px" >'+points.join('')+'</svg>';
}

export function render({identity,domain,km,own,rivals,jobs,towns,notes,clientData:g,options},logo='') {
  const rows=[], e=escape;
  const link = (id,label) => '<a rel="noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(identity.trade)+'&amp;query_place_id='+encodeURIComponent(id)+'">'+e(label)+'</a>';
  const linked = new Map(towns.filter(t=>t.listings?.length).map(t=>[t.town,t.listings.map(p=>link(p.id,p.label)).join(', ')]));
  function table(name,keys,data) {
    rows.push([name,...keys],...data.map(row=>[name,...row]));
    return '<h2>'+e(name)+'</h2>'+(data.length?'<table class="'+(name.startsWith('Google Maps rank')?'towns':'')+'"><thead><tr>'+keys.map(k=>'<th>'+e(k)+'</th>').join('')+'</tr></thead><tbody>'+
      data.map(row=>'<tr>'+row.map((v,i)=>'<td data-label="'+e(keys[i])+'">'+(keys[i]==='First three'&&linked.has(row[1])?linked.get(row[1]):e(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<p>No results to show.</p>');
  }
  const checked=towns.filter(t=>Number.isInteger(t.rank)||String(t.rank).startsWith('Outside'));
  const best=checked.filter(t=>Number.isInteger(t.rank)).sort((a,b)=>a.rank-b.rank)[0];
  const topCount=checked.filter(t=>t.rank<=3).length;
  const first=checked.length?
    'For “'+identity.trade+'”, you appeared in the top three in '+topCount+' of '+checked.length+' towns.'+
    (best?' Your best position was '+best.rank+' in '+best.town+'.':''):'No verified Maps rank for '+domain+'.';
  const priority=f=>/email address starts|dials the wrong/.test(f.title)?-1:/extra 0|different number/.test(f.title)?0:f.level==='fix'?1:2;
  const fixes=[];
  for(const group of Map.groupBy(own.faults.toSorted((a,b)=>priority(a)-priority(b)),f=>f.title+f.how).values()){
    const f=group[0];
    const details=[...new Set(group.map(x=>x.detail).filter(Boolean))];
    const pages=[...new Set(group.flatMap(x=>x.pages))];
    const why=details.length===1?f.title+'. '+details[0]:f.title+(details.length?' ('+details.length+' cases in Site faults)':'');
    const paths=pages.map(p=>{try{const url=new URL(p);if(url.hostname.replace(/^www\./,'')===domain)return url.pathname;}catch{} return p;});
    fixes.push([f.how,why,paths.join(', ')||'/']);
  }
  for (const t of towns) if (!t.page && (t.gsc?.impressions>=30 || t.others.length>=2))
    fixes.push(['Check whether the existing page explains work in '+t.town+'. Only add details for places you serve.',t.gsc?.impressions>=30?t.gsc.impressions+' impressions naming the town':t.others.length+' rivals have local pages',t.gsc?.pageGoogleShows||'/']);
  for (const [job,group] of Map.groupBy(jobs,r=>r[0])) fixes.push(['Check coverage of '+job+' if offered.','Seen on '+group[0][1],group[0][2]]);
  const date=new Date().toLocaleDateString('en-AU',{day:'numeric',month:'long',year:'numeric'});
  rows.push(['Finding',first,date,'Google Maps'],['Website',domain,identity.business,identity.trade,identity.near,...identity.services]);
  let body='<header>'+logo+'<strong>'+e(options.agency)+'</strong> '+date+'</header><h1>'+e(identity.business)+'</h1><aside>'+e(first)+'</aside><p>'+e([domain,identity.near,identity.trade,...identity.services].join(' · '))+'</p>';
  if (fixes.length) body+='<section><strong>Start here</strong><p>'+e(fixes[0][1].replace(/[.]?$/,'.'))+' '+e(fixes[0][0])+'</p><small>On '+e(fixes[0][2].replace(/^\/(,|$)/,'the homepage$1'))+'</small></section>';
  body+='<nav><a href="#towns">Towns</a> · <a href="#competition">Competitors</a> · <a href="#faults">Site faults</a> · <a href="#fixes">Fix list</a> · <a href="#limits">Limits</a></nav><div id="towns"></div>';
  body+='<h2>Google Maps</h2><p>Town centres within '+km+' km. Match each point to its table row. On a phone, swipe across the map.</p><div class="plot">'+map(towns)+'</div><small>Town points from GeoNames (CC BY 4.0). Labels move apart for clarity. Google Maps Places results can differ from what a person sees. Outside means absent from the results returned, up to 60.</small>';
  if (options.sample) body+='<p>'+e(options.sampleNote)+'</p>';
  body+=table('Google Maps rank by town',['No.','Town','Rank','First three','Your page','Rival pages',...(g?.townData?['Town impressions']:[]),'Gap'],towns.map((t,i)=>[i+1,t.town,t.rank,t.top3,t.page||'Not seen',t.others.join(' ')||'None seen',...(g?.townData?[t.gsc?.impressions??'Unknown']:[]),t.gap]));
  if(options.sample) body+=table('Most frequent listings across all towns',['Listing','Towns in first three'],options.sample);
  body+='<div id="competition"></div>'+table(options.sample?'Competitor websites in the first sample':'Competitors',['Listing','Towns in first three','Pages read'],rivals.map(r=>[r.site||r.label,r.count,r.info?.pages??'Unknown']));
  body+=table('Service pages found on rivals but not seen on your site',['Service','Rival page','Check from'],jobs);
  if (g) {
    if (g.totals.length) body+=table('Search Console periods',['From','To','Clicks','Impressions','Average position'],g.totals);
    if(g.rows.length) body+=table('Searches to review',['Finding','Search','Impressions','Pages'],g.rows);
    body+=table('Submitted sitemaps',['Address','Last read','Errors','Warnings'],g.maps);
    body+=table('Index checks',['Page','Google status'],g.indexed);
  }
  const faults=(name,info)=>[...Map.groupBy(info.faults,f=>JSON.stringify([f.title,f.detail,f.level])).values()].map(group=>{
    const f=group[0];
    return [name,f.level,f.title,f.detail,[...new Set(group.flatMap(x=>x.pages))].join(' ')||'/'];
  });
  body+='<div id="faults"></div>'+table('Site faults',['Site','Action','Finding','Evidence','Pages'],faults(domain,own));
  for (const r of rivals) if (r.info) body+='<details><summary>Checks for '+e(r.site)+'</summary>'+table('Checks for '+r.site,['Site','Action','Finding','Evidence','Pages'],faults(r.site,r.info))+'</details>';
  body+='<div id="fixes"></div>'+table('What to do first',['Order','Action','Why','Page'],fixes.map((r,i)=>[i+1,...r]));
  body+='<div id="limits"></div>'+table('What we could not check',['Limits'],[...notes,'Only published HTML was read. A page marked as not seen may still exist. Towns use available GeoNames points.'].map(n=>[n]));
  const html='<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';img-src data:"><title>'+e(identity.business)+'</title><style>'+css+'</style><body>'+body+'</body></html>';
  const width=rows.reduce((n,r)=>Math.max(n,r.length),9);
  return {first,action:fixes[0],html,csv:rows.map(row=>Array.from({length:width},(_,i)=>cell(row[i])).join(',')).join('\r\n')};
}

export async function deliver(data) {
  let logo='';
  if (data.options.logo) try {
    const b=await readFile(data.options.logo);
    const type=b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'png':b.subarray(0,3).toString('hex')==='ffd8ff'?'jpeg':null;
    if (!type || b.length>2e6) throw Error();
    logo='<img alt="" src="data:image/'+type+';base64,'+b.toString('base64')+'">';
  } catch { data.notes.push('Logo unavailable. Use a PNG or JPEG under 2 MB.'); }
  const {html,csv,first,action}=render(data,logo);
  const root=join(homedir(),'Documents','Local SEO Reports');
  await mkdir(root,{recursive:true,mode:0o700});
  const dir=await mkdtemp(join(root,data.domain+'-'));
  const files=[join(dir,'report.html'),join(dir,'report.csv')];
  await Promise.all([html,csv].map((s,i)=>writeFile(files[i],s,{mode:0o600})));
  return {files,first,action,source:'Google Maps',limits:data.notes};
}
