// The person's own Google login and keys. Nothing here leaves their computer except calls to Google.
import { createHash, createSign, randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DIR = () => join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'local-seo-scan'), LOGIN = () => join(DIR(), 'google.json'), KEY = () => join(DIR(), 'maps-key.txt');
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly', json = async (f) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return null; } };
const save = async (f, s) => { await mkdir(DIR(), { recursive: true, mode: 0o700 }); await writeFile(f, s, { mode: 0o600 }); await chmod(f, 0o600); };
export class Setup extends Error {}
export const HOW = {
  search: 'Search Console isn’t connected. In Google Cloud, turn on the Google Search Console API, make an OAuth client of the type Desktop app and download its file. Then use connect_google with the path to that file. A service account key works too: set GOOGLE_APPLICATION_CREDENTIALS to it and add its email as a user in Search Console.',
  maps: 'There’s no Google Maps key. In Google Cloud, turn on Places API (New), make an API key and limit it to that API. In Claude Desktop, paste it in this extension’s settings. Anywhere else, run “node cli.mjs key from the plugin folder” in a terminal and paste it there, or set GOOGLE_MAPS_API_KEY. Don’t paste a key into a chat.',
};

export const creds = async () => (await json(LOGIN())) ?? (process.env.GOOGLE_APPLICATION_CREDENTIALS ? json(process.env.GOOGLE_APPLICATION_CREDENTIALS) : null);
export const mapsKey = async () => process.env.GOOGLE_MAPS_API_KEY?.replace(/^\$\{.*\}$/, '').trim() || (await readFile(KEY(), 'utf8').catch(() => '')).trim();
export const saveKey = async (k) => { if (!/^[\w-]{20,}$/.test(k.trim())) throw new Setup('That doesn’t look like a Google API key.'); await save(KEY(), k.trim() + '\n'); };

let held = { at: 0 }; const b64 = (x) => Buffer.from(x).toString('base64url');
const post = async (url, form) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form), signal: AbortSignal.timeout(20000) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Setup(j.error === 'invalid_grant' ? 'Your Google sign-in has run out. Use connect_google again. While the consent screen is in Testing, Google ends each sign-in after 7 days. Publishing it stops that.' : `Google said no to the sign-in: ${j.error_description ?? j.error ?? r.status}`); return j; };
async function token() {
  const c = await creds(); if (!c) throw new Setup(HOW.search); const who = c.client_email ?? c.refresh_token; if (held.who === who && held.at > Date.now() + 60000) return held.token; let j;
  if (c.type === 'service_account') { const now = Math.floor(Date.now() / 1000), head = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: c.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))}`; j = await post('https://oauth2.googleapis.com/token', { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${createSign('RSA-SHA256').update(head).sign(c.private_key, 'base64url')}` }); }
  else if (c.refresh_token) j = await post('https://oauth2.googleapis.com/token', { grant_type: 'refresh_token', client_id: c.client_id, client_secret: c.client_secret, refresh_token: c.refresh_token });
  else throw new Setup('That file isn’t a sign-in or a service account key. If it’s an OAuth client file, use connect_google with it.');
  held = { who, token: j.access_token, at: Date.now() + (j.expires_in ?? 3600) * 1000 }; return held.token;
}

/** Starts the sign-in. Gives back the address to open, and a promise that settles once the person has approved it. */
export async function startLogin(file) {
  file = file.trim().replace(/^~(?=[\\/])/, homedir()); const c = await json(file), o = c?.installed; if (!o?.client_id) throw new Setup(c?.web ? 'That’s a Web client. Make one of the type Desktop app.' : `Couldn’t read an OAuth client in ${file}. Give the full path to the file.`);
  const state = randomBytes(16).toString('hex'), check = randomBytes(32).toString('base64url'); let ok, no; const done = new Promise((a, b) => { ok = a; no = b; }); done.catch(() => {});
  const web = createServer(async (q, r) => { const end = (s, code = 200) => r.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }).end(s); let u; try { u = new URL(`http://127.0.0.1${q.url}`); } catch { return end('', 400); } if (u.pathname !== '/') return end('', 404); if (u.searchParams.get('state') !== state) return end('This sign-in link has gone stale. Start again.', 400);
    try { if (u.searchParams.get('error')) throw new Setup(`Google said: ${u.searchParams.get('error')}`); const j = await post('https://oauth2.googleapis.com/token', { grant_type: 'authorization_code', code: u.searchParams.get('code') ?? '', client_id: o.client_id, client_secret: o.client_secret, redirect_uri: back, code_verifier: check }); if (!j.refresh_token) throw new Setup('Google didn’t send a lasting sign-in. Try again.'); await save(LOGIN(), JSON.stringify({ type: 'authorized_user', client_id: o.client_id, client_secret: o.client_secret, refresh_token: j.refresh_token }, null, 2)); held = { at: 0 }; end('Connected. You can close this and go back to your chat.'); ok(); } catch (e) { end(e.message, 400); no(e); } finally { web.close(); clearTimeout(stop); } });
  await new Promise((a) => web.listen(0, '127.0.0.1', a)); const back = `http://127.0.0.1:${web.address().port}/`, stop = setTimeout(() => { web.close(); no(new Setup('Nobody approved the sign-in within 10 minutes.')); }, 600000); stop.unref();
  return { done, url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: o.client_id, redirect_uri: back, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state, code_challenge: createHash('sha256').update(check).digest('base64url'), code_challenge_method: 'S256' })}` };
}

async function call(url, o = {}) {
  for (let i = 0; ; i++) { const r = await fetch(url, { ...o, signal: AbortSignal.timeout(60000) }), j = await r.json().catch(() => ({})); if (r.ok) return j; if (url.includes('places.googleapis.com')) throw new Setup('Google Maps request failed (' + r.status + ').'); if (!url.includes('places.googleapis.com') && (r.status === 429 || r.status >= 500) && i < 2) { await new Promise((a) => setTimeout(a, 1000 * 2 ** i)); continue; } throw new Setup(`Google answered ${r.status}: ${(j.error?.message ?? 'no reason given').slice(0, 300)}`); }
}
const search = async (path, body) => call(`https://searchconsole.googleapis.com/webmasters/v3/${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
export const sites = async () => ((await search('sites')).siteEntry ?? []).filter((s) => s.permissionLevel !== 'siteUnverifiedUser').map((s) => ({ property: s.siteUrl, access: s.permissionLevel }));
export async function propertyFor(host) { const all = await sites(), h = host.replace(/^www\./, ''), hit = all.filter((s) => (s.property.startsWith('sc-domain:') ? h === s.property.slice(10) || h.endsWith(`.${s.property.slice(10)}`) : new URL(s.property).hostname.replace(/^www\./, '') === h && new URL(s.property).pathname === '/')); return (hit.find((s) => s.property.startsWith('sc-domain:')) ?? hit.find((s) => s.property.startsWith('https:')) ?? hit[0])?.property ?? null; }
export const dates = (days = 90) => { const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); return { startDate: d(days + 2), endDate: d(3) }; };
/** Rows from Search Console, up to max. Google leaves out rare searches, so these never add up to the full total. */
export async function searchRows(property, { dimensions = ['query'], days = 90, startDate, endDate, filters = [], max = 25000 } = {}) {
  if (endDate && !startDate) throw new Error('Give a start date too.'); const when = startDate ? { startDate, endDate: endDate ?? dates().endDate } : dates(days), rows = [], size = Math.min(max, 25000);
  while (rows.length < max) { const j = await search(`sites/${encodeURIComponent(property)}/searchAnalytics/query`, { ...when, dimensions, rowLimit: size, startRow: rows.length, ...(filters.length ? { dimensionFilterGroups: [{ filters }] } : {}) }); const got = j.rows ?? []; rows.push(...got); if (got.length < size) break; }
  return { ...when, rows: rows.slice(0, max).map((r) => ({ ...Object.fromEntries(dimensions.map((d, i) => [d, r.keys[i]])), clicks: r.clicks, impressions: r.impressions, position: Math.round(r.position * 10) / 10 })) };
}
// Space free page requests across concurrent scans in this server. Never retry paid calls.
let nextPageAt = 0;
async function freePage(url, options) {
  for (let i=0; ;i++) {
    const at = Math.max(Date.now(),nextPageAt);
    nextPageAt = at + 160;
    await new Promise(resolve=>setTimeout(resolve,at-Date.now()));
    try { return await call(url,options); }
    catch(err) {
      if (i>=3 || !/429|5\d\d/.test(err.message)) throw err;
      nextPageAt = Math.max(nextPageAt,Date.now()+5000*2**i);
    }
  }
}
/** One Google Maps search from one spot. Asking for IDs alone is free. Names and websites count towards the person's monthly allowance. */
export async function mapSearch(textQuery, lat, lon, { radius = 2000, fields = 'places.id', pages = 1 } = {}) {
  const key = await mapsKey(), out = []; if (!key) throw new Setup(HOW.maps); let pageToken;
  for (let n = 0; n < pages; n++) { const j = await (fields==='places.id'?freePage:call)('https://places.googleapis.com/v1/places:searchText', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'x-goog-fieldmask': pages > 1 ? `${fields},nextPageToken` : fields }, body: JSON.stringify({ textQuery, pageSize: 20, locationBias: { circle: { center: { latitude: lat, longitude: lon }, radius } }, ...(pageToken ? { pageToken } : {}) }) }); out.push(...(j.places ?? [])); if (!(pageToken = j.nextPageToken)) break; }
  return out;
}
export async function pageSpeed(url, strategy = 'mobile') {
  const key = await mapsKey(), q = new URLSearchParams({ url, strategy }); for (const c of ['performance', 'seo', 'accessibility']) q.append('category', c); if (key) q.set('key', key);
  const j = await call(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`), l = j.lighthouseResult, f = j.loadingExperience?.metrics ?? {}; return { url, strategy, scores: Object.fromEntries(Object.entries(l?.categories ?? {}).map(([k, v]) => [k, Math.round((v.score ?? 0) * 100)])), test: Object.fromEntries(['largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift'].map((k) => [k, l?.audits?.[k]?.displayValue ?? null])), realVisitors: Object.keys(f).length ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { at75: v.percentile, rating: v.category }])) : 'Not enough visitors for Google to say' };
}

export async function website(id) {
  const result = await call('https://places.googleapis.com/v1/places/' + encodeURIComponent(id), {
    headers: { 'x-goog-api-key': await mapsKey(), 'x-goog-fieldmask': 'websiteUri' }
  });
  return result.websiteUri;
}
export const sitemaps = property => search('sites/' + encodeURIComponent(property) + '/sitemaps');
export async function inspect(siteUrl, inspectionUrl) {
  const result = await call('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
    method: 'POST', headers: { authorization: 'Bearer ' + await token(), 'content-type': 'application/json' },
    body: JSON.stringify({ siteUrl, inspectionUrl })
  });
  return result.inspectionResult?.indexStatusResult?.coverageState ?? 'Unknown';
}
