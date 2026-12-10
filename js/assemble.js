// Puts the raw tabs and the Trello read together into the data the page uses. The same function serves tools/export.mjs
// (raw files written by the refresh task) and the Apps Script backend (rows read live from the sheets).

import { buildCemeteries, buildOns, buildOps, buildProjects, buildThemes } from './build.js';

const sourceOf = (r) => ({ source: r.source, capturedAt: r.capturedAt });
const rowsOf = (r) => (r && Array.isArray(r.values) ? r.values : []);

/**
 * raws: { projects, upcoming, onsProfiles, onsShowcase, cemShowcase, cemCandidates, themes } (each { values, source,
 * capturedAt } or null) and trello ({ json, source, capturedAt } or null). Returns { projects, ons, ops, cemeteries,
 * themes }, each with its own generatedAt and sources, leaving out any whose required inputs are missing. `placeInfo` is optional
 * WikiTree+ place data for the One Place Study continents (see buildOps).
 */
export function assemble(raws, trello, generatedAt, placeInfo = null) {
  const used = (...list) => list.filter(Boolean).map(sourceOf);
  const out = {};
  if (raws.projects) out.projects = { generatedAt, sources: used(raws.projects, raws.upcoming), ...buildProjects(rowsOf(raws.projects), rowsOf(raws.upcoming)) };
  if (raws.onsProfiles) out.ons = { generatedAt, sources: used(raws.onsProfiles, raws.onsShowcase), ...buildOns(rowsOf(raws.onsProfiles), rowsOf(raws.onsShowcase)) };
  if (trello) out.ops = { generatedAt, sources: used(trello), ...buildOps(trello.json, placeInfo) };
  if (raws.cemShowcase && raws.cemCandidates) {
    out.cemeteries = { generatedAt, sources: used(raws.cemShowcase, raws.cemCandidates), ...buildCemeteries(rowsOf(raws.cemShowcase), rowsOf(raws.cemCandidates)) };
  }
  if (raws.themes) out.themes = { generatedAt, sources: used(raws.themes), ...buildThemes(rowsOf(raws.themes)) };
  return out;
}
