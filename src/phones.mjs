// Phone numbers for Australia, New Zealand, the UK and the US and Canada. Everything is compared as plain local digits.
const RULES = {
  AU: { code: '61', trunk: '0', good: /^(0[2378][2-9]\d{7}|04\d{8}|1[38]00\d{6}|13\d{4}|000)$/, short: /^[2-9]\d{7}$/, find: /(?<![\d.])(?:\+?61[\s.()-]*(?:\(?0\)?)?[\s.-]*[2-478]|\(?0[2-478]\)?)(?:[\s.()-]{0,3}\d){8}(?!\d)|(?<![\d$.])1[38]00(?:[\s.-]?\d){6}(?!\d)|(?<![\d$.,/-])13[\s-]?\d\d[\s-]?\d\d(?![\d,/-]|\.\d|\w)/g },
  NZ: { code: '64', trunk: '0', good: /^(0[34679]\d{7}|02\d{7,9}|0800\d{6,7}|0508\d{6}|111)$/, short: /^[2-9]\d{6}$/, find: /(?:\+?64[\s.()-]*(?:\(?0\)?)?[\s.-]*[2-9]|\(?0[2-9]\)?)(?:[\s.()-]{0,3}\d){7,9}(?!\d)|0800(?:[\s.-]?\d){6,7}(?!\d)/g },
  UK: { code: '44', trunk: '0', good: /^(0[1235789]\d{8,9}|999)$/, short: /^\d{6,8}$/, find: /(?:\+44[\s.()-]*(?:\(?0\)?)?[\s.-]*[1-9]|(?<!\d)\(?0[1235789])(?:[\s.()-]{0,3}\d){8,9}(?!\d)/g },
  US: { code: '1', trunk: '', good: /^([2-9]\d{2}[2-9]\d{6}|911)$/, short: /^[2-9]\d{6}$/, find: /(?<![\d-])(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?[2-9]\d{2}[\s.-]?\d{4}(?!\d)/g },
};
export const countries = Object.keys(RULES);
export const guessCountry = (host) => (/\.nz$/.test(host) ? 'NZ' : /\.uk$/.test(host) ? 'UK' : /\.au$/.test(host) ? 'AU' : /\.(us|ca)$/.test(host) ? 'US' : null);
export function digits(raw, country) {
  const r = RULES[country]; let s = raw; try { s = decodeURIComponent(raw); } catch { /* use it as it is */ }
  s = s.split(/[;,]|ext/i)[0]; const plus = /^\s*(\+|00)/.test(s); let d = s.replace(/\D/g, ''); if (plus) d = d.replace(/^00/, '');
  if (d.startsWith(r.code) && (plus || d.length >= 11)) { const rest = d.slice(r.code.length).replace(/^0/, ''); return /^1[38]00|^13\d{4}$/.test(rest) && country === 'AU' ? rest : r.trunk + rest; }
  return plus ? '+' + d : d;
}
// A number starting + with another country's code is left alone
/** Which country a site's numbers belong to, when the web address doesn't say. */
export function guessFrom(pages) {
  const n = { AU: 0, NZ: 0, UK: 0, US: 0 }; for (const p of pages) { for (const t of p.tels) for (const c of countries) if (new RegExp(`^\\s*(\\+|00)\\s*${RULES[c].code}`).test(t.dial)) n[c] += 3; for (const x of p.ld) { const m = JSON.stringify(x).match(/"addressCountry":\s*(?:\{[^}]*"name":\s*)?"(AU|NZ|UK|GB|US|CA)/); if (m) n[{ GB: 'UK', CA: 'US' }[m[1]] ?? m[1]] += 3; } for (const c of countries) if (inText(p.text, c).length) n[c]++; }
  const top = Math.max(...Object.values(n)); return top ? countries.find((c) => n[c] === top) : null;
}
export const usable = (d, country) => RULES[country].good.test(d) || /^\+\d{8,15}$/.test(d);
export const noAreaCode = (d, country) => RULES[country].short.test(d);
// ABNs, licence numbers and bank details aren't phone numbers
const PAPERS = /\b(?:a\.?b\.?n|a\.?c\.?n|lic(?:en[cs]e)?|qbcc|rec|arc|bsb|acc(?:oun)?t|nzbn|vat|company|reg(?:istration)?)\b\.?\s*(?:no|number|num|#)?[\s.:#-]*[a-z]{0,4}\d[\d ]*[a-z]?\b/gi;
export const inText = (s, country) => [...s.replace(PAPERS, ' | ').matchAll(RULES[country].find)].map((m) => ({ raw: m[0].trim(), d: digits(m[0], country) })).filter((x) => usable(x.d, country));
export const madeUp = (d) => d.length > 4 && (/^\D*(\d)\1+$/.test(d) || /^0?1?(1234567890?|123456789|0123456789)$/.test(d) || /^(04)?(12345678|0{8})$/.test(d) || /^\d{3}55501\d\d$/.test(d));
export const slip = (a, b) => a.length === b.length && ([...a].sort().join('') === [...b].sort().join('') || [...a].filter((c, i) => c !== b[i]).length <= 2);
export const nice = (d) => (/^0[2378]\d{8}$/.test(d) ? d.replace(/(..)(....)(....)/, '$1 $2 $3') : /^04\d{8}$/.test(d) ? d.replace(/(....)(...)(...)/, '$1 $2 $3') : /^1[38]00\d{6}$/.test(d) ? d.replace(/(....)(...)(...)/, '$1 $2 $3') : /^[2-9]\d{9}$/.test(d) ? d.replace(/(...)(...)(....)/, '($1) $2-$3') : d);
