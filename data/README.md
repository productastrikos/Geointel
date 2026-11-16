# Data package

ASTRIKOS GEOINTEL is a procedurally-generated exercise scenario, not a live GIS data consumer —
there is no pipeline that ingests a province's worth of shapefiles or satellite rasters at
startup. This file is honest about that: it lists the real places in this codebase where a real
external file is actually read, what each one feeds, and exactly what to download and where to
put it. It does not invent a larger data-ingestion story than the app actually has.

## Real file-drop integration points

| Dataset | Hazard(s) | In use? | File to add | Feeds |
|---|---|---|---|---|
| Census of India 2011 district age-sex tables (or WorldPop/HRSL alternative) | All 4 | No — honest empty state shown today | `data/raw/demographics/census2011_district_age_sex.csv` — see `data/raw/demographics/README.md` for exact columns and source URLs | Demographics map layer (Situational Awareness), Humanitarian Needs group breakdown (Resources & Assets) |
| CCTV camera recordings | All 4 | No — "Feed not connected" placeholder shown today | `public/cctv/<hazard>/<cameraId>.mp4` — see `public/cctv/README.md` for the current real camera ids | CCTV feed panel (Situational Awareness map) |

Both are wired already: dropping a correctly-named file into either path makes it appear with no
further code changes (the demographics one also needs `npx tsx scripts/process-demographics.ts`
run once afterward to build `public/data/demographics.json`).

## What everything else on the Sources page represents

The Sources page (Reference → Sources) lists the real agencies (NDRF, DDMA, SEOC, IMD, CWC, NCS,
BRO, IDRN, NDMA SACHET, Bhuvan/NRSC, etc.) this exercise models and cites for realism — the "⓵"
icon on every map layer, KPI tile and screen header points back to the same list. These are not
files this app downloads and parses; they are the real-world organisations a genuine response
would coordinate with, included so the exercise's doctrine (who reports what, who is Lead on
which function) is grounded in real agencies rather than invented ones. Each entry's licence field
and provenance chip say plainly that the number on screen is a scenario estimate, never a live
feed from that agency.

## Large files

`data/raw/**` and `public/cctv/**` are excluded from git (see `.gitignore`) except for their own
`README.md` files — any real dataset or clip you add stays local, never committed.
