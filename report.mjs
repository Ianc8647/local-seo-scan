#!/usr/bin/env node
import { stat, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { check } from './src/checks.mjs';
import { readFolder, readSite } from './src/crawl.mjs';
import { countries, guessCountry, guessFrom } from './src/phones.mjs';
import { csv, html, text } from './src/report.mjs';
import { TRADES } from './src/trades.mjs';

const HELP = `
Checks a local business website for faults that turn customers away,
and compares it with the rivals nearby.

  node cli.mjs report yoursite.com.au
  node cli.mjs report yoursite.com.au --trade plumber --near "Newcastle, AU"
  node cli.mjs report ./my-site                a folder of HTML files

Rivals
  --trade plumber          ${Object.keys(TRADES).slice(0, 6).join(', ')},
                           ${Object.keys(TRADES).slice(6).join(', ')}, or any other word
  --near "Town, COUNTRY"   or a point like "-32.93,151.78"
  --rivals a.com,b.com     name them yourself. Best: whoever beats you on Google
  --km 20  --top 8         how far to look, and how many to read

If it guesses wrong
  --towns "Newtown, Ashfield"    --services "Hot water, Blocked drains"
  --country AU                   phone rules: ${countries.join(', ')}
  --pages 80                     the most pages to read on each website

Save it
  --html report.html  --csv report.csv  --json report.json
  --name "Tap & Co"                       for the top of the web page
`;
const S = { type: 'string' }, B = { type: 'boolean' }; let a;
// Node won't take a value that starts with a minus, so a southern map point is joined to its option first
const argv = []; for (const x of process.argv.slice(2)) /^-\d/.test(x) && argv.at(-1) === '--near' ? argv[argv.length - 1] += `=${x}` : argv.push(x);
try { a = parseArgs({ args: argv, allowPositionals: true, options: { trade: S, near: S, rivals: S, km: S, top: S, towns: S, services: S, country: S, pages: S, html: S, csv: S, json: S, name: S, help: { ...B, short: 'h' } } }); } catch (e) { console.error(e.message + '\n' + HELP); process.exit(2); }
const [where, extra] = a.positionals, o = a.values, list = (s) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean), num = (k, d) => { const n = Number(o[k] ?? d); if (!(n > 0)) throw new Error(`--${k} needs a number above 0.`); return n; };
if (o.help || (!where && !o.trade)) { console.log(HELP); process.exit(o.help ? 0 : 2); }
const log = (s) => process.stderr.write(s + '\n');
try {
  if (extra) throw new Error(`Only one website at a time. Put names with spaces in quotes: "${where} ${extra}".`);
  if ((o.near || o.rivals) && !o.trade) throw new Error('Add --trade so it knows which jobs to look for, like --trade plumber.');
  if (o.trade && !o.near && !o.rivals) throw new Error('Add --near "Town, COUNTRY" to find rivals, or name them with --rivals.');
  const max = num('pages', 80), km = num('km', 20), top = num('top', 8); let r = {}, site = null, folder = false;
  if (o.country && !countries.includes(o.country.toUpperCase())) throw new Error(`--country can be ${countries.join(', ')}.`);
  if (where) {
    folder = await stat(where).then((s) => s.isDirectory(), () => false); let h = ''; if (!folder) try { h = new URL(/^https?:/i.test(where) ? where : `https://${where}`).hostname; } catch { throw new Error(`${where} isn’t a web address or a folder.`); }
    log(`Reading ${where}`); site = await (folder ? readFolder(where) : readSite(where, { max, local: true })); r = check(site, { country: o.country?.toUpperCase() ?? guessCountry(h) ?? guessFrom(site.pages) ?? 'AU', towns: list(o.towns), services: list(o.services) });
  }
  if (o.trade) {
    // If the rivals half fails, you still get the first half
    try { const { findRivals } = await import('./src/rivals.mjs'); r.compared = await findRivals({ trade: o.trade, near: o.near, rivals: list(o.rivals), km, top, max, log, site: folder ? '' : where, pages: site?.pages, left: site?.left }); }
    catch (e) { const m = e.message; if (!where) throw new Error(m); log(`\nCouldn’t compare rivals. ${m}`); process.exitCode = 1; }
  }
  console.log(text(r, process.stdout.isTTY));
  for (const [k, make] of [['html', () => html(r, { date: new Date().toLocaleDateString('en-AU', { dateStyle: 'long' }), name: o.name })], ['csv', () => csv(r)], ['json', () => JSON.stringify(r, null, 2) + '\n']]) if (o[k]) { await writeFile(o[k], make()); console.log(`Saved ${o[k]}`); }
} catch (e) { console.error(`\n${e.message}`); process.exit(1); }
