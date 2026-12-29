// Businesses near a place, from Overture Maps open data. No key. It reads only the slices of the file that cover your area.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { asyncBufferFromUrl, compressors, parquetMetadataAsync, parquetReadObjects } from '../vendor/hyparquet.mjs';

const BUCKET = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/', SIDES = ['xmin', 'xmax', 'ymin', 'ymax'];
const listing = async (q) => { const r = await fetch(`${BUCKET}?list-type=2&${q}`); if (!r.ok) throw new Error(`The map data answered with ${r.status}. Try again later.`); return r.text(); };
export async function newest() { const all = [...(await listing('prefix=release/&delimiter=/')).matchAll(/<Prefix>release\/([\d.-]+)\/<\/Prefix>/g)].map((m) => m[1]).sort(); if (!all.length) throw new Error('No map data found.'); return all.at(-1); }
const boxes = (md) => md.row_groups.map((g) => SIDES.map((s) => { const st = g.columns.find((c) => c.meta_data.path_in_schema.join('.') === `bbox.${s}`)?.meta_data.statistics; return s.endsWith('min') ? st?.min_value ?? st?.min ?? -999 : st?.max_value ?? st?.max ?? 999; }));

export async function placesNear(lat, lon, km, log = () => {}) {
  const release = await newest(), dy = km / 110.57, dx = km / (111.32 * Math.cos(lat * Math.PI / 180)), hit = ([x0, x1, y0, y1]) => x0 <= lon + dx && x1 >= lon - dx && y0 <= lat + dy && y1 >= lat - dy;
  const files = [...(await listing(`prefix=release/${release}/theme=places/type=place/`)).matchAll(/<Key>([^<]+)<\/Key>[^]*?<Size>(\d+)/g)].map((m) => ({ key: m[1], size: Number(m[2]) }));
  const cache = join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'local-seo-scan'), at = join(cache, `${release}.json`); let index = await readFile(at, 'utf8').then(JSON.parse, () => null);
  const open = async (f) => { const file = await asyncBufferFromUrl({ url: BUCKET + f.key, byteLength: f.size }); return { file, metadata: await parquetMetadataAsync(file, { initialFetchSize: 3_600_000 }) }; }, opened = new Map();
  if (!index) { log(`First run: fetching the index for map release ${release}, about 60 MB`); index = Object.fromEntries(await Promise.all(files.map(async (f) => { const o = await open(f), b = boxes(o.metadata); if (b.some(hit)) opened.set(f.key, o); return [f.key, b]; }))); await mkdir(cache, { recursive: true }).then(() => writeFile(at, JSON.stringify(index))).catch(() => {}); }
  log('Reading the map'); const rows = [];
  for (const f of files) { const b = index[f.key] ?? []; if (!b.some(hit)) continue; const o = opened.get(f.key) ?? await open(f); let start = 0; const jobs = []; o.metadata.row_groups.forEach((g, i) => { const n = Number(g.num_rows); if (hit(b[i])) jobs.push([start, start + n]); start += n; });
    for (const [rowStart, rowEnd] of jobs) rows.push(...await parquetReadObjects({ ...o, compressors, rowStart, rowEnd, columns: ['names', 'taxonomy', 'operating_status', 'phones', 'websites', 'addresses', 'bbox'] })); }
  const away = (x, y) => Math.hypot((x - lon) * 111.32 * Math.cos(lat * Math.PI / 180), (y - lat) * 110.57);
  return { release, places: rows.map((r) => ({ name: r.names?.primary ?? '', kind: r.taxonomy?.primary ?? '', closed: /closed/.test(r.operating_status ?? ''), phone: (r.phones?.[0] ?? '').replace(/\D/g, ''), web: r.websites?.[0] ?? '', town: r.addresses?.[0]?.locality ?? '', lat: r.bbox.ymin, lon: r.bbox.xmin, km: away(r.bbox.xmin, r.bbox.ymin) })).filter((p) => p.name && p.km <= km).sort((a, b) => a.km - b.km) };
}
