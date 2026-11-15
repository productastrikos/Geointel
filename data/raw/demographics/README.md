# Demographics data — what to download and where to put it

The app's Demographics map layer (Situational Awareness) shows a per-district breakdown of
women, children (0-4, 5-14), elderly (60+), pregnant women, and persons with disabilities. No
file is bundled with the repo — the layer currently shows an honest empty state until real data
is placed here.

## What to download

Pick ONE of these (district-level age/sex structure for Arunachal Pradesh and Gujarat):

1. **Census of India 2011 — District Primary Census Abstract (age-sex tables)**
   Search "Census 2011 District Primary Census Abstract Arunachal Pradesh" / "...Gujarat" on
   `censusindia.gov.in` (Primary Census Abstract Data section) or `census2011.co.in` (per-district
   pages list population by age group and sex). Download the district-level table for each state
   this app covers.
2. **WorldPop age-sex-structure rasters** — `worldpop.org` → Population → Age/sex structures →
   India. These are rasters (per-pixel), not district tables — would need an extra zonal-statistics
   step (not built here) to aggregate to district level.
3. **Meta High Resolution Settlement Layer (HRSL)** — `data.humdata.org`, search "Meta HRSL India
   age sex" or check Meta's Data for Good portal. Also raster-based.

Census of India (#1) is the most direct fit for this loader, since it already has the needed
breakdown at a usable administrative level.

## Where to put it

Save the downloaded table as a CSV at:

```
data/raw/demographics/census2011_district_age_sex.csv
```

Expected columns (header row, exact names):

```
district,total_population,women,children_0_4,children_5_14,elderly_60_plus
```

(`women`, `children_0_4`, etc. are raw counts for that district from the census table — the loader
converts them to shares itself. `district` must match this app's district names exactly — see
`simulation/types.ts`'s `District.name` / the `districts` array in `server/seed/fixtures/*.ts`.)

Pregnant-women and persons-with-disabilities shares are NOT requested above — Census 2011 does
carry a disability table but at a different structure; for now the loader falls back to the
documented national estimate constants in `src/lib/demographics.ts`
(`FALLBACK_DISABILITY_SHARE`, `FALLBACK_PREGNANT_SHARE`) for those two fields specifically, and
labels them as estimates in the UI rather than presenting them as census data.

## Processing

Once the CSV above exists, run:

```
npx tsx scripts/process-demographics.ts
```

This writes `public/data/demographics.json`, which the app's Demographics layer reads directly
(no server/database change needed, no `db:seed` required). Nothing needs to be rebuilt or
reseeded — refreshing the page is enough once that file exists.
