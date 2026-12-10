#!/usr/bin/env node
// Turns the raw capture files in data/raw/ into the files the page reads:
//   data/projects.json, data/ons.json, data/ops.json, data/cemeteries.json, data/themes.json
// and data/data.js (the same content as one script file, so the page also opens by double-clicking index.html).
//
// The raw files are written by the refresh task (see README.md). Each is { "values": [[...], ...] } for a sheet tab, or
// { "lists": {...} } for Trello. A raw file may also carry "capturedAt" (an ISO time); without it the file's own
// modification time is used.
//
// Usage: node tools/export.mjs [--raw data/raw] [--out data]

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from '../js/assemble.js';
import { placeIndexFromGeoJson } from '../js/regions.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : fallback;
};
const rawDir = opt('--raw', join(root, 'data', 'raw'));
const outDir = opt('--out', join(root, 'data'));

const generatedAt = new Date().toISOString();
const problems = [];

/** Reads one raw file; returns { json, capturedAt } or null (and notes the problem) when it is missing or broken. */
function readRaw(file, required = true) {
  const path = join(rawDir, file);
  if (!existsSync(path)) {
    if (required) problems.push(`Missing raw file ${file}.`);
    return null;
  }
  try {
    const json = JSON.parse(readFileSync(path, 'utf8'));
    return { json, capturedAt: json.capturedAt || statSync(path).mtime.toISOString(), source: json.source || file };
  } catch (err) {
    problems.push(`Could not read ${file}: ${err.message}`);
    return null;
  }
}

const sheet = (raw) => (raw ? { values: Array.isArray(raw.json.values) ? raw.json.values : [], source: raw.source, capturedAt: raw.capturedAt } : null);

const trelloRaw = readRaw('trello-ops.json');
// Optional: WikiTree+'s One Place Study file (https://plus.wikitree.com/Categories/CIBOnePlaceStudy.json) saved as data/raw/cib-one-place-study.json.
// With it, a study whose continent the word lists do not know gets one from its category's location.
const placeFile = readRaw('cib-one-place-study.json', false);
const placeIndex = placeFile ? placeIndexFromGeoJson(placeFile.json) : null;
const out = assemble(
  {
    projects: sheet(readRaw('project-showcase.json')),
    upcoming: sheet(readRaw('upcoming.json', false)),
    onsProfiles: sheet(readRaw('ons-profiles.json')),
    onsShowcase: sheet(readRaw('ons-showcase.json', false)),
    cemShowcase: sheet(readRaw('cemetery-showcase.json')),
    cemCandidates: sheet(readRaw('cemetery-candidates.json')),
    themes: sheet(readRaw('themes.json')),
  },
  trelloRaw ? { json: trelloRaw.json, source: trelloRaw.source, capturedAt: trelloRaw.capturedAt } : null,
  generatedAt,
  placeIndex,
);

mkdirSync(outDir, { recursive: true });
for (const [name, data] of Object.entries(out)) writeFileSync(join(outDir, `${name}.json`), JSON.stringify(data, null, 1) + '\n');
writeFileSync(join(outDir, 'data.js'), `// Written by tools/export.mjs at ${generatedAt}. Do not edit.\nwindow.SHOWCASE_DATA = ${JSON.stringify({ generatedAt, ...out })};\n`);

let warningCount = 0;
for (const [name, data] of Object.entries(out)) {
  const n = (data.warnings || []).length;
  warningCount += n;
  const counts = Object.entries(data)
    .filter(([, v]) => Array.isArray(v) && !['sources', 'warnings'].includes(name))
    .map(([k, v]) => `${v.length} ${k}`)
    .filter((t) => !t.endsWith(' sources') && !t.endsWith(' warnings'));
  console.log(`${name}.json: ${counts.join(', ')}; ${n} data warning${n === 1 ? '' : 's'}`);
}
for (const p of problems) console.error(`PROBLEM: ${p}`);
console.log(`Wrote ${Object.keys(out).length} data files and data.js to ${outDir}`);
process.exitCode = problems.length ? 1 : 0;
