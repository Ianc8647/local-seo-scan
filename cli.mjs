#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { saveKey, startLogin } from './src/google.mjs';
const [cmd, file] = process.argv.slice(2), HELP = `local-seo-scan                      start the server (your AI app does this for you)
local-seo-scan login CLIENT_FILE    sign in to your own Search Console, read only
local-seo-scan key                  save your own Google Maps key
local-seo-scan report SITE ...      make a report without an AI app. Add --help for more`;
try {
  if (!cmd) await (await import('./src/server.mjs')).serve();
  else if (cmd === 'login' && file) { const l = await startLogin(file); console.log(`Open this in your browser and approve it:\n\n${l.url}\n`); await l.done; console.log('Connected.'); }
  else if (cmd === 'key') { if (process.stdin.isTTY) console.log('Paste your Google Maps key and press Enter:'); for await (const line of createInterface({ input: process.stdin })) { await saveKey(line); console.log('Saved.'); break; } process.exit(); }
  else if (cmd === 'report') { process.argv.splice(2, 1); await import('./report.mjs'); }
  else { console.log(HELP); if (!['help', '--help', '-h'].includes(cmd)) process.exitCode = 1; }
} catch (e) { console.error(e.message); process.exitCode = 1; }
