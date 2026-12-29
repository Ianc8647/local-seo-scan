// node --test  Everything runs on made-up sites. Nothing goes out to the internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { brandOf, next, searchesFor } from './src/area.mjs';
import { check, sort } from './src/checks.mjs';
import { readFolder, readSite } from './src/crawl.mjs';
import { readPage } from './src/html.mjs';
import { digits, inText, madeUp, slip } from './src/phones.mjs';
import { compare, pick, read, spot } from './src/rivals.mjs';
import { html, text } from './src/report.mjs';
import { trade } from './src/trades.mjs';

const page = (body, url = 'http://a.example/x', head = '') => ({ ...readPage(`<title>T ${url}</title>${head}<body>${body}`, url), key: url });
const titles = (pages, o) => check({ name: 'x', pages, dead: [], left: 0, stopped: '' }, o).findings.map((f) => `${f.level}: ${f.title}`);
const has = (list, re) => assert.ok(list.some((t) => re.test(t)), `wanted ${re} in\n${list.join('\n')}`), hasnt = (list, re) => assert.ok(!list.some((t) => re.test(t)), `didn't want ${re} in\n${list.join('\n')}`);

test('the broken example has its faults, the fixed one has none', async () => {
  const bad = check(await readFolder(new URL('example/broken', import.meta.url).pathname)).findings.map((f) => f.title), good = check(await readFolder(new URL('example/fixed', import.meta.url).pathname)).findings;
  for (const re of [/dials the wrong number/, /template’s address/, /Restaurant/, /2 different phone numbers/, /24 hours in one place/, /talks about Numbat Flat/, /nearly the same page/]) has(bad, re);
  assert.deepEqual(good, []);
});
test('phone numbers read the same however they’re written', () => {
  for (const s of ['+61 2 5550 0142', '+61 (0)2 5550 0142', '(02) 5550 0142', '02-5550-0142', '0061255500142', '61255500142', '%2B61255500142', '0255500142;ext=2']) assert.equal(digits(s, 'AU'), '0255500142', s);
  assert.equal(digits('1300 555 010', 'AU'), '1300555010'); assert.equal(digits('+61 1300 555 010', 'AU'), '1300555010'); assert.equal(digits('+44 (0)20 7946 0018', 'UK'), '02079460018'); assert.equal(digits('+1 (202) 555-0143', 'US'), '2025550143');
  assert.deepEqual(inText('Ring 0491 570 006 or (02) 5550 0142. ABN 12 345 678 901', 'AU').map((x) => x.d), ['0491570006', '0255500142']);
  assert.ok(madeUp('1234567890')); assert.ok(madeUp('0400000000')); assert.ok(slip('0255500142', '0255500124')); assert.ok(!slip('0255500142', '0398887777'));
});
test('phone buttons', () => {
  const one = (href, words) => titles([page(`<main><p>Ring <a href="${href}">${words}</a></p></main>`)]);
  has(one('tel:0255500124', '02 5550 0142'), /^fix.*wrong number/); has(one('tel:0398887777', '02 5550 0142'), /^check.*different number/); has(one('tel:55500142', '02 5550 0142'), /area code/); has(one('tel:1234567890', 'Call now'), /sample number/); has(one('tel:', 'Call now'), /no number/);
  for (const h of ['tel:+61255500142', 'tel:(02)%205550%200142', 'tel:0255500142']) assert.deepEqual(one(h, '02 5550 0142'), [], h);
  assert.deepEqual(one('tel:0255500142', 'Call now'), []); has(titles([page('<p>Ring 02 5550 0142</p>')]), /can be tapped/);
});
test('email links', () => { const one = (to, w = 'Email') => titles([page(`<p><a href="mailto:${to}">${w}</a></p>`)]); has(one('info@yourdomain.com'), /template/); has(one('jobs'), /won’t work/); has(one('a@tap.example', 'b@tap.example'), /shows one address/); assert.deepEqual(one('jobs@tap.example?subject=Hi'), []); });
test('hours: only clashes are raised', () => { has(titles([page('<p>Open 24/7</p>'), page('<p>Mon to Fri 7am - 5pm</p>', 'http://a.example/c')]), /24 hours in one place/); has(titles([page('<p>Mon to Fri 7am - 5pm</p>'), page('<p>Monday to Friday 8am - 4pm</p>', 'http://a.example/c')]), /opening hours/); assert.deepEqual(titles([page('<p>Mon to Fri 7am - 5pm <a href="/c">More</a></p>'), page('<a href="/x">Home</a><p>Monday to Friday 7:00 am to 5:00 pm. Saturday 8am - 12pm</p>', 'http://a.example/c')]), []); });
test('messy HTML doesn’t stop it', () => { const p = page('<div><p>One<p>Two <a href=/a>link<li>x</div></span><script>if(a<b){}</script><!-- <a href="/no">no</a> --><a href="/b"><img alt="Bee"></a>'); assert.deepEqual(p.links.map((l) => l.text), ['link', 'Bee']); assert.doesNotMatch(p.text, /if\(a|no</); assert.ok(page('<'.repeat(20000)).text); });
test('towns and services sort themselves out', () => {
  const nav = '<nav><a href="/">Home</a><a href="/hot-water">Hot water</a><a href="/about">About</a></nav>', mk = (u, h) => page(`${nav}<main><h1>${h}</h1></main>`, `http://a.example${u}`);
  const r = sort([mk('/', 'Plumber in Newtown'), mk('/hot-water', 'Hot water repairs'), mk('/about', 'About us'), mk('/plumber-ashfield', 'Plumber in Ashfield'), mk('/areas/glebe', 'Plumbing Glebe'), mk('/blog/flood-in-ashfield', 'Flood in Ashfield'), mk('/fast', 'Fixed in Minutes')]);
  assert.deepEqual(r.towns.sort(), ['Ashfield', 'Glebe']); assert.deepEqual(r.jobs.map((j) => j.name), ['Hot water']);
});
test('menu links don’t count as links between pages', () => {
  const mk = (u, h, b, m = '') => page(`<nav>${m}</nav><main><h1>${h}</h1>${b}</main>`, `http://a.example${u}`), all = '<a href="/hot-water">Hot water</a><a href="/plumber-glebe">Glebe</a>';
  has(titles([mk('/', 'Home', '', all), mk('/hot-water', 'Hot water', '<p>We put in a lot of new hot water tanks around Glebe.</p>', all), mk('/plumber-glebe', 'Plumber in Glebe', '', all)]), /no link from any service page/);
  hasnt(titles([mk('/', 'Home', '', all), mk('/hot-water', 'Hot water', '<p>Tanks in <a href="/plumber-glebe">Glebe</a>.</p>', all), mk('/plumber-glebe', 'Plumber in Glebe', '<p><a href="/hot-water">Hot water</a></p>', all)]), /town page/);
});
test('the report can’t be broken by a page’s own words', () => { const r = check({ name: '<script>x', pages: [page('<p><a href="tel:0255500124">02 5550 0142 &lt;img src=x onerror=1&gt;</a></p>')], dead: [], left: 0, stopped: '' }); assert.doesNotMatch(html(r, { date: 'today' }), /<img src=x|<script>x/); assert.ok(text(r).length > 50); });

const serve = async (files, ip, extra = {}) => { const hits = [], s = createServer((q, r) => { hits.push(q.url); const f = extra[q.url] ?? files[q.url]; r.writeHead(f === undefined ? 404 : 200, { 'content-type': /\.(txt|xml)$/.test(q.url) ? 'text/plain' : 'text/html' }).end(f ?? 'no'); }); await new Promise((ok) => s.listen(0, ip, ok)); return { url: `http://${ip}:${s.address().port}/`, hits, stop: () => s.close() }; };
const site = (jobs, towns) => { const nav = `<nav>${[...jobs, ...towns].map((x) => `<a href="/${x[0]}">${x[1]}</a>`).join('')}</nav>`, o = { '/': `<title>Home</title>${nav}<h1>Plumbers</h1><p>We work in Glebe too.</p>` }; for (const [u, h] of [...jobs, ...towns]) o[`/${u}`] = `<title>${h}</title>${nav}<main><h1>${h}</h1><p>Words about ${h}.</p></main>`; return o; };
test('reads a live site, keeps to robots.txt, and finds dead links', async () => {
  const s = await serve({ ...site([['hot-water', 'Hot water']], []), '/': '<h1>Hi</h1><a href="/hot-water">Hot</a><a href="/gone">Old</a><a href="/private/x">P</a><a href="https://other.example/">O</a>' }, '127.0.0.1', { '/robots.txt': 'User-agent: *\nDisallow: /private/' });
  try { const r = await readSite(s.url, { local: true }); assert.equal(r.pages.length, 2); assert.equal(r.dead.length, 1); assert.ok(!s.hits.some((h) => h.startsWith('/private'))); assert.equal((await readSite(s.url, { max: 1, local: true })).pages.length, 1); } finally { s.stop(); }
});
test('lines rivals up against you', async () => {
  const t = trade('plumbers'), S = await Promise.all([serve(site([['hot-water', 'Hot water']], [['plumber-glebe', 'Plumber in Glebe'], ['plumber-ashfield', 'Plumber in Ashfield']]), '127.0.0.1'), serve(site([['hot-water-repairs', 'Hot water repairs']], [['plumber-glebe', 'Plumbing Glebe']]), '127.0.0.1'), serve(site([['blocked-drains', 'Blocked drains']], [['plumber-ashfield', 'Plumber in Ashfield']]), '127.0.0.1')]);
  try { const [a, b, you] = await Promise.all(S.map(async (s) => read(await readSite(s.url, { local: true }), t, ['Glebe', 'Ashfield']))), r = compare(you, [{ site: 'a', read: a }, { site: 'b', read: b }], t), row = (l, n) => l.find((x) => x.name === n);
    assert.equal(row(r.towns, 'Glebe').rivals.length, 2); assert.equal(row(r.towns, 'Glebe').you, 'mentioned'); assert.equal(row(r.towns, 'Ashfield').you, '/plumber-ashfield'); assert.equal(row(r.jobs, 'Hot water').rivals.length, 2); assert.equal(row(r.jobs, 'Hot water').you, null); assert.equal(row(r.jobs, 'Blocked drains').rivals.length, 0);
  } finally { S.forEach((s) => s.stop()); }
});
test('the map list drops doubles, shops, shut ones and you', () => {
  const p = (name, o = {}) => ({ name, kind: 'plumbing', closed: false, phone: '', web: '', town: '', km: 1, ...o });
  const r = pick([p('Tap Co', { web: 'https://www.tap.example/', phone: '61255500142' }), p('Tap Co Pty Ltd'), p('Other name', { phone: '0255500142' }), p('Pipe Supplies'), p('Gone', { closed: true }), p('Me', { web: 'me.example' }), p('Glebe Plumbing', { kind: 'contractor', web: 'https://facebook.com/x' }), p('Cafe', { kind: 'cafe' })], trade('plumber'), 'me.example');
  assert.deepEqual(r.kept.map((k) => k.name), ['Tap Co', 'Glebe Plumbing']); assert.deepEqual(r.out, { shut: 1, supplier: 1, double: 2, you: 1 }); assert.equal(r.elsewhere, 1); assert.equal(r.kept[1].site, '');
});

// Everything below is a false alarm or a miss that a tester found
import { writeFile, mkdtemp, mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { guessFrom } from './src/phones.mjs';
const folder = async (files) => { const d = await mkdtemp(join(tmpdir(), 'lsc-')); for (const [n, b] of Object.entries(files)) { await mkdir(join(d, n, '..'), { recursive: true }); await writeFile(join(d, n), b); } return d; };

test('papers and dates aren’t phone numbers', () => { for (const s of ['ABN 61 412 345 678', 'ABN 30412345678', 'ABN: 12 345 678 901', 'Lic. 134567C', 'Licence No. 131234', 'on 13.10.24', '$131,234']) assert.deepEqual(inText(s, 'AU'), [], s); assert.equal(inText('ABN 61 412 345 678. Ring 0412 555 010', 'AU').length, 1); assert.equal(inText('Call 13 12 34.', 'AU').length, 1); });
test('real mailboxes aren’t called templates', () => { for (const m of ['mail', 'email', 'name', 'info']) assert.deepEqual(titles([page(`<p><a href="mailto:${m}@tap.net.au">Email</a></p>`)]), [], m); });
test('service pages for the home town are service pages', () => { const mk = (u, h) => page(`<main><h1>${h}</h1></main>`, `http://a.example${u}`), r = sort([mk('/', 'Home'), mk('/implants-newcastle', 'Implants in Newcastle'), mk('/whitening-newcastle', 'Whitening in Newcastle'), mk('/dentist-newcastle', 'Dentist in Newcastle')]); assert.equal(r.areas.length, 1); assert.deepEqual(r.jobs.map((j) => j.name), ['Implants', 'Whitening']); assert.deepEqual(inText('01 02 03 04 05 06 07', 'AU'), []); });
test('services aren’t towns, and towns without “in” are', () => {
  const mk = (u, h) => page(`<main><h1>${h}</h1></main>`, `http://a.example${u}`), T = (...x) => sort([mk('/', 'Home'), ...x.map((a) => mk(...a))]).towns.sort();
  assert.deepEqual(T(['/blocked-drains', 'Specialists in Blocked Drains']), []); assert.deepEqual(T(['/plumber-maitland/', 'Plumber Maitland'], ['/plumber-cessnock/', 'Plumber Cessnock']), ['Cessnock', 'Maitland']); assert.deepEqual(T(['/plumber-maitland/index.html', 'Plumber in Maitland']), ['Maitland']); assert.deepEqual(T(['/plumber-reviews', 'Plumber Reviews'], ['/plumber-jobs', 'Plumber Jobs']), []); assert.deepEqual(T(['/blocked-drains-lane-cove/', 'Blocked Drains in Lane Cove']), ['Lane Cove']);
});
test('clean addresses, stray signs and junk links are fine', async () => { const d = await folder({ 'index.html': '<h1>A</h1><a href="/about">About</a><a href="/cdn-cgi/l/email-protection">e</a><a href="tel:">x</a>', 'about.html': '<title>B</title><a href="/">Home</a><a href="/100%-guarantee">G</a>', '404.html': '<title>C</title>gone' }), f = check(await readFolder(d)).findings.map((x) => x.title); hasnt(f, /no link from anywhere/); assert.equal(f.filter((x) => /isn’t there/.test(x)).length, 1); });
test('a wrapper named after a sidebar isn’t a menu', () => { assert.equal(page('<div class="content-sidebar-wrap"><p><a href="/a">A</a></p></div>').links[0].menu, false); assert.equal(page('<div class="sidebar"><p><a href="/a">A</a></p></div>').links[0].menu, true); });
test('redirected links count, ?page_id pages are read, and nasty robots rules don’t hang', async () => {
  const s = createServer((q, r) => { if (q.url === '/old') return r.writeHead(301, { location: '/drains/' }).end(); const p = { '/': '<title>a</title><a href="/old">D</a><a href="/?page_id=2&utm_source=x">2</a><a href="/' + 'a'.repeat(120) + '">l</a>', '/drains/': '<title>b</title>x', '/?page_id=2': '<title>c</title>y', '/robots.txt': `User-agent: *\nDisallow: /${'a*'.repeat(14)}b\nDisallow: /*.php$` }[q.url]; r.writeHead(p ? 200 : 404, { 'content-type': q.url.endsWith('txt') ? 'text/plain' : 'text/html' }).end(p ?? ''); }); await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  try { const r = await readSite(`http://127.0.0.1:${s.address().port}/`, { local: true }); assert.equal(r.pages.length, 3); hasnt(check(r).findings.map((f) => f.title), /no link from anywhere/); } finally { s.close(); }
});
test('old encodings and broken markup', async () => { const d = await folder({ 'index.html': Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<p>Ring 02 5550 0142</p>', 'utf16le')]), 'b.html': Buffer.from('<meta charset="windows-1252"><p>7am \x96 5pm Monday</p>', 'latin1') }), s = await readFolder(d); assert.equal(inText(s.pages.map((p) => p.text).join(' '), 'AU').length, 1); assert.match(s.pages.map((p) => p.text).join(' '), /7am \u2013 5pm/); const t = Date.now(); page('<div>x'.repeat(40000)); assert.ok(Date.now() - t < 2000); assert.doesNotMatch(page('<p>a\x1b[31mb</p>').text, /\x1b/); });
test('the country comes from the numbers when the address doesn’t say', () => { assert.equal(guessFrom([page('<a href="tel:+12025550143">(202) 555-0143</a>')]), 'US'); assert.equal(guessFrom([page('<a href="tel:+442079460018">020 7946 0018</a>')]), 'UK'); assert.equal(guessFrom([page('<p>02 5550 0142</p>')]), 'AU'); });
test('different days can have different hours', () => { hasnt(titles([page('<p>Monday 8am - 5pm</p><p>Thursday 8am - 8pm</p>')]), /opening hours/); });
test('rivals: names, listings and doubles', () => { const p = (name, web = '') => ({ name, kind: 'painting', closed: false, phone: '', web, town: '', km: 1 }); assert.equal(pick([p('Smart Painting'), p('Stuart Painters')], trade('painter')).kept.length, 2); assert.equal(pick([p('A', 'paintrabbit.com.au')], trade('painter')).kept[0].site, 'paintrabbit.com.au'); assert.equal(pick([p('Coast', 'a.example'), p('Coast', 'b.example')], trade('painter')).kept.length, 2); assert.throws(() => trade('!!!')); });
test('the commands in the help work', () => { const run = (...a) => { try { return execFileSync(process.execPath, ['cli.mjs', 'report', ...a], { encoding: 'utf8', stdio: 'pipe', cwd: import.meta.dirname }); } catch (e) { return e.stdout + e.stderr; } }; assert.match(run('example/broken'), /wrong number/); assert.match(run('example/broken', '--near', '-32.93,151.78'), /Add --trade/); assert.match(run('nope nope'), /isn’t a web address/); });

test('searches are matched to the right town', () => { const m = searchesFor(['Belmont', 'Belmont North', 'Cardiff'], [{ query: 'plumber belmont north', clicks: 1, impressions: 10, position: 4 }, { query: 'belmont plumber', clicks: 2, impressions: 30, position: 8 }, { query: 'cardiffs', clicks: 9, impressions: 9, position: 1 }]); assert.equal(m.get('Belmont').impressions, 30); assert.equal(m.get('Belmont North').impressions, 10); assert.equal(m.get('Cardiff').impressions, 0); assert.equal(searchesFor(['Newcastle', 'New Castle'], [{ query: 'newcastle plumber', clicks: 0, impressions: 5, position: 1 }]).get('Newcastle').impressions, 5); });
test('what a town needs comes from the numbers', () => { const n = (google, page, o) => next({ google, page }, { site: true, search: true, ...o }); assert.equal(n({ impressions: 50, position: 20 }, null)[0], 1); assert.equal(n({ impressions: 1, position: 96 }, null)[0], 4); assert.equal(n({ impressions: 50, position: 20 }, '/a')[0], 2); assert.equal(n({ impressions: 50, position: 3 }, '/a')[0], 6); assert.equal(n({ impressions: 50, position: 2 }, '/')[0], 6); assert.match(n({ impressions: 50, position: 3, pageGoogleShows: '/' }, '/a')[1], /mostly shows/); assert.match(n({ impressions: 50 }, null, { left: 9 })[1], /in the ones we read/); });
test('searches for the business by name are left out', () => { const t = trade('plumber'), b = brandOf('acmeplumbing.com.au', ['Newcastle'], t); assert.ok(b('acme plumbing newcastle')); assert.ok(!b('plumber newcastle')); assert.equal(brandOf('newcastleplumber.com.au', ['Newcastle'], t), null); });
test('places are found however they’re written', async () => { const at = async (s) => (await spot(s, () => {})).label; for (const [s, l] of [['Newcastle NSW', 'Newcastle, AU'], ['Vancouver, BC', 'Vancouver, CA'], ['Austin, Texas', 'Austin, US'], ['Dublin, Ireland', 'Dublin, IE'], ['London, England', 'London, GB'], ['Newcastle, UK', 'Newcastle upon Tyne, GB'], ['Orange, CA, US', 'Orange, US'], ['Paris', 'Paris, FR']]) assert.equal(await at(s), l); await assert.rejects(at('Newcastle'), /more than one/i); });
test('it won’t read private addresses, even through a redirect', async () => { const s = createServer((q, r) => r.end('<title>x</title>')); await new Promise((a) => s.listen(0, '127.0.0.1', a)); try { for (const h of ['127.0.0.1', 'localhost', '[::1]', '[::ffff:127.0.0.1]', '2130706433', '169.254.169.254']) await assert.rejects(readSite(`http://${h}:${s.address().port}/`), /private address/, h); } finally { s.close(); } });
test('Google: sign-in, Search Console and Maps against a stand-in', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lss-')), real = globalThis.fetch, seen = []; process.env.XDG_CONFIG_HOME = dir; delete process.env.GOOGLE_APPLICATION_CREDENTIALS; delete process.env.GOOGLE_MAPS_API_KEY;
  const g = await import('./src/google.mjs'), reply = (o, status = 200) => new Response(JSON.stringify(o), { status });
  globalThis.fetch = async (u, o = {}) => { u = String(u); if (u.startsWith('http://127.0.0.1')) return real(u, o); seen.push({ u, o }); if (u.includes('oauth2')) return reply({ access_token: 't', refresh_token: 'r', expires_in: 3600 }); if (u.endsWith('/sites')) return reply({ siteEntry: [{ siteUrl: 'sc-domain:tap.example', permissionLevel: 'siteOwner' }, { siteUrl: 'https://no.example/', permissionLevel: 'siteUnverifiedUser' }] }); if (u.includes('searchAnalytics')) return reply({ rows: [{ keys: ['plumber cardiff'], clicks: 1, impressions: 9, position: 12.34 }] }); if (u.includes('places')) return reply({ places: [{ id: 'x', displayName: { text: 'Tap' } }] }); return reply({ error: { message: 'no' } }, 403); };
  try {
    await assert.rejects(g.sites(), /isn’t connected/); const f = join(dir, 'c.json'); await writeFile(f, JSON.stringify({ installed: { client_id: 'i', client_secret: 's' } })); const l = await g.startLogin(f), q = new URL(l.url).searchParams; assert.match(q.get('scope'), /webmasters\.readonly$/);
    assert.equal((await real(q.get('redirect_uri') + '/')).status, 404); assert.equal((await real(`${q.get('redirect_uri')}?state=wrong&code=c`)).status, 400); await real(`${q.get('redirect_uri')}?state=${q.get('state')}&code=c`); await l.done; assert.equal((await stat(join(dir, 'local-seo-scan/google.json'))).mode & 0o777, 0o600);
    assert.equal((await g.sites()).length, 1); assert.equal(await g.propertyFor('www.tap.example'), 'sc-domain:tap.example'); assert.equal(await g.propertyFor('notap.example'), null); assert.deepEqual((await g.searchRows('sc-domain:tap.example')).rows, [{ query: 'plumber cardiff', clicks: 1, impressions: 9, position: 12.3 }]);
    await assert.rejects(g.mapSearch('a', 1, 2), /no Google Maps key/); await g.saveKey('A'.repeat(39)); assert.equal((await g.mapSearch('a', 1, 2))[0].id, 'x'); assert.ok(!seen.some((s) => s.u.includes('A'.repeat(39))));
  } finally { globalThis.fetch = real; delete process.env.XDG_CONFIG_HOME; }
});
test('the server speaks MCP', async () => {
  const p = spawn(process.execPath, ['cli.mjs'], { cwd: import.meta.dirname, env: { ...process.env, XDG_CONFIG_HOME: join(tmpdir(), 'lss-none'), GOOGLE_MAPS_API_KEY: '' } }); let out = ''; p.stdout.on('data', (d) => { out += d; }); const say = (id, method, params) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  say(1, 'initialize', { protocolVersion: '2025-06-18' }); p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\nnot json\n'); say(2, 'tools/list'); say(3, 'tools/call', { name: 'connection_status', arguments: {} }); say(4, 'tools/call', { name: 'scan_area', arguments: { trade: 'plumber' } }); say(5, 'tools/call', { name: 'toString' }); say(6, 'nope'); p.stdin.end(); await once(p, 'close');
  const m = Object.fromEntries(out.trim().split('\n').map(JSON.parse).map((x) => [x.id, x])); assert.equal(m[1].result.protocolVersion, '2025-06-18'); assert.equal(m[2].result.tools.length, 8); assert.match(m[3].result.content[0].text, /isn’t connected/); assert.equal(m[4].result.isError, true); assert.equal(m[5].error.code, -32602); assert.equal(m[6].error.code, -32601); assert.equal(m.null.error.code, -32700);
});

import { identify, audit, nearby } from './src/analysis.mjs';
import { ranks } from './src/scan.mjs';
import { render } from './src/deliver.mjs';
test('a home page covers the correct suburb, and blog posts are not services', async()=>{
  const p = page('<h1>Plumber Cardiff South</h1>','https://tap.example/','<meta property="og:site_name" content="Tap Works"><meta name="description" content="Our plumbers">');
  const web = {name:'tap.example',pages:[p,page('<h1>Hot water</h1>','https://tap.example/blog/hot-water')],dead:[]};
  const identity=await identify(web);
  assert.equal(identity.trade,'plumber');
  assert.equal(identity.business,'Tap Works');
  assert.equal(p.description,'Our plumbers');
  const info=audit(web,'plumber',['Cardiff','Cardiff South']);
  assert.equal(info.towns.get('cardiff south'),'/');
  assert.equal(info.towns.has('cardiff'),false);
  assert.equal(info.jobs.size,0);
  await assert.rejects(nearby('Newcastle',10),/more than one/);
});
test('Maps uses a service alone, keeps completed towns and counts repeat top three',async()=>{
  const towns=[1,2,3].map(lat=>({town:'Town '+lat,lat,lon:0}));
  const notes=[];
  const result=await ranks({towns,identity:{trade:'plumber'}},'a',notes,()=>{},async(q,lat,lon,options)=>{
    assert.equal(q,'plumber'); assert.deepEqual(options,{pages:3});
    if(lat===2)throw Error();
    return ['b','c','a','d'].map(id=>({id}));
  });
  assert.deepEqual(result,[['b',2],['c',2]]);
  assert.deepEqual(towns.map(t=>t.rank),[3,'Unavailable',3]);
  assert.equal(notes.length,1);
});
test('report escapes untrusted data and shows missing checks',()=>{
  const data={identity:{trade:'plumber',business:'<script>bad</script>',services:[]},domain:'tap.example',km:2,
    own:{faults:[]},rivals:[],jobs:[],towns:[{town:'=NOW()',lat:1,lon:2,rank:'Unavailable',others:[]}],notes:['Could not read'],options:{}};
  const r=render(data);
  assert.doesNotMatch(r.html,/<script>/);
  assert.match(r.html,/Could not read/);
  assert.match(r.csv,/'=NOW/);
});
test('checks robots before the first page and keeps sitemap-only dead pages', async()=>{
  const s=await serve({'/robots.txt':'User-agent: *\nDisallow: /keep-out','/':'<title>Home</title>','/keep-out':'Private'},'127.0.0.1');
  try {
    await assert.rejects(readSite(s.url+'keep-out',{local:true}),/robots/);
    assert.deepEqual(s.hits,['/robots.txt']);
  } finally {s.stop();}
  const files={'/':'<title>Home</title>'}, m=await serve(files,'127.0.0.1');
  try {
    files['/sitemap.xml']='<urlset><url><loc>'+m.url+'gone</loc></url></urlset>';
    assert.equal((await readSite(m.url,{local:true})).deadListed.length,1);
  } finally {m.stop();}
});

test('the end of a service area is not an address',async()=>{
  const p=page('<h1>SEO agency for businesses</h1><p>Gosford up to Taree, NSW</p>','https://demo.example.com.au/');
  const info=await identify({pages:[p],name:'demo.example.com.au'});
  assert.equal(info.near,undefined);
  assert.equal(info.trade,'seo agency');
});
test('a phone link behind an email address needs a fix',()=>{
  const p=page('<a href="tel:0255500142">team@tap.example</a>','https://tap.example/');
  const info=audit({pages:[p],name:'tap.example',dead:[]},'plumber',[]);
  assert.ok(info.faults.some(x=>x.title.includes('starts a phone call') && x.pages[0]===p.url));
});
test('an example listing is not another business phone',()=>{
 const p=page('<p>Example Plumbing</p><p>Phone</p><p>0491 570 006</p><p>Hours</p><p>Mon</p><p>Call us</p><p>02 5550 0142</p>');
 hasnt(titles([p]),/different phone numbers/);
});
