import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const escape = s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cell = value=>'"'+String(value??'').replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"';
const css = 'body{max-width:1120px;margin:auto;padding:4vw;color:#182e39;font:16px/1.5 system-ui}header{display:flex;align-items:center;gap:1rem}img{max-width:155px;max-height:56px}h1,h2{line-height:1.18;letter-spacing:-.03em}h1{font-size:clamp(2rem,5vw,3.6rem);margin:.5em 0}h2{margin-top:2em;border-top:2px solid #183848;padding-top:.7em}strong{color:#096554}aside{padding:1rem 1.4rem;background:#eaf6f1;border-left:4px solid #087a66;font-size:1.18rem}svg{display:block;max-width:760px;margin:auto;width:100%}table{width:100%;border-collapse:collapse;font-size:.9rem}td,th{text-align:left;vertical-align:top;padding:.65rem;overflow-wrap:anywhere;border-bottom:1px solid #ccdadc}th{background:#183848;color:white}tr:nth-child(even){background:#f3f7f8}small{color:#425b64}p,li,aside{overflow-wrap:anywhere}@media screen and (max-width:700px){thead{display:none}tr,td{display:block}tr{padding:8px;border-top:2px solid #183848}td:before{content:attr(data-label);display:block;font-weight:bold;color:#096554}}@media print{@page{margin:12mm}body{padding:0;font-size:10pt}table{font-size:8pt}th{color:#172d38;background:white}td,th{padding:4px}h2,h1{break-after:avoid}tr,svg,aside{break-inside:avoid}svg{max-height:105mm}*{print-color-adjust:exact}}';

function map(towns) {
  const lat = towns.map(t=>t.lat), lon = towns.map(t=>t.lon);
  const west=Math.min(...lon), north=Math.max(...lat), ratio=Math.cos(lat[0]*Math.PI/180);
  const width=(Math.max(...lon)-west)*ratio, height=north-Math.min(...lat);
  const scale=Math.min(640/(width||1e-6),440/(height||1e-6));
  const used=[];
  const points=towns.map((t,i)=>{
    const x=360+((t.lon-west)*ratio-width/2)*scale, y=260+(north-t.lat-height/2)*scale;
    let a=x,b=y;
    for (let k=1;k<1600 && used.some(([u,v])=>Math.hypot(a-u,b-v)<25);k++) {
      a=Math.min(704,Math.max(16,x+4*Math.sqrt(k)*Math.cos(k*2.4)));
      b=Math.min(504,Math.max(16,y+4*Math.sqrt(k)*Math.sin(k*2.4)));
    }
    used.push([a,b]);
    const fill='#195d69';
    return '<g><title>'+escape(t.town)+'</title><path stroke="#65838a" d="M'+x+' '+y+' L'+a+' '+b+'"/><circle cx="'+a+'" cy="'+b+'" r="12" fill="'+fill+'"/><text x="'+a+'" y="'+(b+4)+'" text-anchor="middle" font-size="11" fill="white">'+(i+1)+'</text></g>';
  });
  return '<svg role="img" aria-label="Town centres, north up" viewBox="0 0 720 520" style="background:#edf4f5">'+points.join('')+'</svg>';
}

export function render({identity,domain,km,own,rivals,jobs,towns,notes,clientData:g,options},logo='') {
  const rows=[], e=escape;
  function table(name,keys,data) {
    rows.push([name,...keys],...data.map(row=>[name,...row]));
    return '<h2>'+e(name)+'</h2>'+(data.length?'<table><thead><tr>'+keys.map(k=>'<th>'+e(k)+'</th>').join('')+'</tr></thead><tbody>'+
      data.map(row=>'<tr>'+row.map((v,i)=>'<td data-label="'+e(keys[i])+'">'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<p>No results to show.</p>');
  }
  const checked=towns.filter(t=>Number.isInteger(t.rank)||String(t.rank).startsWith('Outside'));
  const first=checked.length?domain+' appeared in the first three in '+checked.filter(t=>t.rank<=3).length+' of '+checked.length+' towns checked for “'+identity.trade+'”.':'No verified Maps rank for '+domain+'.';
  const fixes=own.faults.toSorted((a,b)=>Number(b.level==='fix')-Number(a.level==='fix')).map(f=>[f.how,f.title,f.pages.join(' ')||'/']);
  for (const t of towns) if (!t.page && (t.gsc?.impressions>=30 || t.others.length>=2))
    fixes.push(['Check whether the existing page explains work in '+t.town+'. Only add details for places you serve.',t.gsc?.impressions>=30?t.gsc.impressions+' impressions naming the town':t.others.length+' rivals have local pages',t.gsc?.pageGoogleShows||'/']);
  for (const [job,url,page] of jobs) fixes.push(['Check coverage of '+job+' if offered.','A rival covers it at '+url,page]);
  const date=new Date().toISOString().slice(0,10);
  rows.push(['Finding',first,date,'Google Maps'],['Website',domain,identity.business,identity.trade,identity.near,...identity.services]);
  let body='<header>'+logo+'<strong>'+e(options.agency)+'</strong> '+date+'</header><h1>'+e(identity.business)+'</h1><aside>'+e(first)+'</aside><p>'+e([domain,identity.near,identity.trade,...identity.services].join(' · '))+'</p>';
  body+='<h2>Google Maps</h2><p>Town centres within '+km+' km. Numbers match the table. Use each number to find the rank in the table.</p>'+map(towns)+'<small>Town points from GeoNames (CC BY 4.0). Labels move apart for clarity. Google Maps Places results can differ from what a person sees. Outside means absent from the results returned, up to 60.</small>';
  body+=table('Google Maps rank by town',['No.','Town','Rank','First three','Your page','Rival pages',...(g?['Town impressions']:[]),'Gap'],towns.map((t,i)=>[i+1,t.town,t.rank,t.top3,t.page||'Not seen',t.others.join(' ')||'None seen',...(g?[t.gsc?.impressions??'Unknown']:[]),t.gap]));
  body+=table('Competitors',['Listing','Towns in first three','Pages read'],rivals.map(r=>[r.site||r.label,r.count,r.info?.pages??'Unknown']));
  body+=table('Service pages seen only on rival sites',['Service','Rival page','Check from'],jobs);
  if (g) {
    body+=table('Search Console periods',['From','To','Clicks','Impressions','Average position'],g.totals);
    body+=table('Searches to review',['Finding','Search','Impressions','Pages'],g.rows);
    body+=table('Submitted sitemaps',['Address','Last read','Errors','Warnings'],g.maps);
    body+=table('Index checks',['Page','Google status'],g.indexed);
  }
  const faults=(name,info)=>info.faults.map(f=>[name,f.level,f.title,f.detail,f.pages.join(' ')||'/']);
  body+=table('Site faults',['Site','Action','Finding','Evidence','Pages'],faults(domain,own));
  for (const r of rivals) if (r.info) body+=table('Checks for '+r.site,['Site','Action','Finding','Evidence','Pages'],faults(r.site,r.info));
  body+=table('What to do first',['Order','Action','Why','Page'],fixes.map((r,i)=>[i+1,...r]));
  body+=table('What we could not check',['Limits'],[...notes,'Only published HTML was read. A page marked as not seen may still exist. Towns use available GeoNames points.'].map(n=>[n]));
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
