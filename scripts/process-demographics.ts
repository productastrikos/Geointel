/**
 * Converts data/raw/demographics/census2011_district_age_sex.csv (see that directory's README for
 * exactly where to get this file) into public/data/demographics.json, which the app's Demographics
 * map layer (Situational Awareness) fetches directly at display time. Does nothing destructive if
 * the raw file is missing — just reports what's needed and exits, same honest-empty-state
 * philosophy as the layer itself.
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const RAW_PATH = resolve(__dirname, '../data/raw/demographics/census2011_district_age_sex.csv');
const OUT_PATH = resolve(__dirname, '../public/data/demographics.json');

interface Row {
  district: string;
  womenShare: number;
  children0to4Share: number;
  children5to14Share: number;
  elderly60PlusShare: number;
  pregnantWomenShare: number;
  personsWithDisabilitiesShare: number;
  source: string;
  isEstimate: { pregnantWomenShare: true; personsWithDisabilitiesShare: true };
}

const FALLBACK_DISABILITY_SHARE = 0.022;
const FALLBACK_PREGNANT_SHARE = 0.0092;

function main() {
  if (!existsSync(RAW_PATH)) {
    console.log(`No raw file at ${RAW_PATH} — nothing to process. See data/raw/demographics/README.md for what to download.`);
    return;
  }
  const csv = readFileSync(RAW_PATH, 'utf-8').trim().split('\n');
  const header = csv[0].split(',').map((h) => h.trim());
  const col = (name: string) => header.indexOf(name);
  const rows: Row[] = csv.slice(1).map((line) => {
    const cells = line.split(',');
    const total = Number(cells[col('total_population')]);
    return {
      district: cells[col('district')].trim(),
      womenShare: Number(cells[col('women')]) / total,
      children0to4Share: Number(cells[col('children_0_4')]) / total,
      children5to14Share: Number(cells[col('children_5_14')]) / total,
      elderly60PlusShare: Number(cells[col('elderly_60_plus')]) / total,
      pregnantWomenShare: FALLBACK_PREGNANT_SHARE,
      personsWithDisabilitiesShare: FALLBACK_DISABILITY_SHARE,
      source: 'Census of India 2011 (District Primary Census Abstract); pregnant-women and disability shares are national estimates, not district data',
      isEstimate: { pregnantWomenShare: true, personsWithDisabilitiesShare: true },
    };
  });
  writeFileSync(OUT_PATH, JSON.stringify(rows, null, 2));
  console.log(`Wrote ${rows.length} district rows to ${OUT_PATH}`);
}

main();
