#!/usr/bin/env node
// Fetch references by DOI as CSL-JSON (doi.org content negotiation) and merge them into refs.json.
//   node tools/doi.mjs <refs.json> <doi> [<doi> ...]        e.g. 10.1145/192161.192167
// The id is family name + year of the first author ("sims1994"), with a/b when taken. Check every entry by eye:
// publishers' metadata has odd capitals, missing pages and conference names in the wrong field.
import fs from 'node:fs';
const [file, ...dois] = process.argv.slice(2);
if (!file || !dois.length) { console.log('usage: node tools/doi.mjs <refs.json> <doi> ...'); process.exit(2); }
const refs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const keep = ['type', 'title', 'author', 'editor', 'container-title', 'collection-title', 'event-title', 'event-place',
  'publisher', 'publisher-place', 'volume', 'issue', 'page', 'issued', 'DOI', 'URL', 'ISBN', 'ISSN'];
for (const raw of dois) {
  const doi = raw.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
  if (refs.some(r => (r.DOI || '').toLowerCase() === doi.toLowerCase())) { console.log('have ' + doi); continue; }
  const res = await fetch('https://doi.org/' + doi, { headers: { Accept: 'application/vnd.citationstyles.csl+json' } });
  if (!res.ok) { console.log(`fail ${doi}: HTTP ${res.status}`); continue; }
  const j = await res.json();
  const r = Object.fromEntries(keep.filter(k => j[k] != null).map(k => [k, j[k]]));
  if (Array.isArray(r['container-title'])) r['container-title'] = r['container-title'][0];
  if (r.issued && !r.issued['date-parts']) delete r.issued;
  for (const k of ['author', 'editor']) if (r[k]) r[k] = r[k].map(a => a.literal ? { literal: a.literal } : { family: a.family, given: a.given });
  if (r.type === 'proceedings-article') r.type = 'paper-conference';     // Crossref's name for it
  if (r.type === 'journal-article') r.type = 'article-journal';
  if (r.URL && /doi\.org\//.test(r.URL)) delete r.URL;                     // the DOI is the link
  for (const k of ['title', 'container-title']) if (typeof r[k] === 'string') r[k] = r[k].replace(/\s+/g, ' ').trim();
  const base = ((r.author?.[0]?.family || 'anon') + (r.issued?.['date-parts']?.[0]?.[0] || '')).toLowerCase()
    .normalize('NFD').replace(/[^a-z0-9]/g, '');
  let id = base, n = 0;
  while (refs.some(x => x.id === id)) id = base + 'abcdefgh'[n++];
  refs.push({ id, ...r });
  console.log(`add ${id}: ${r.title}`);
}
fs.writeFileSync(file, JSON.stringify(refs, null, 1) + '\n');
