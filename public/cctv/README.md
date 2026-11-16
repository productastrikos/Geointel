# CCTV clips — what to add and where

The CCTV camera layer (any hazard → map → "CCTV cameras" layer → click a camera marker) plays a
real clip if one exists here, and shows an honest "Feed not connected" placeholder otherwise. No
clips are bundled with the repo — this is real footage you supply, never generated, scraped or
faked.

## Where to put a clip

`public/cctv/<hazard>/<cameraId>.mp4`, where `<hazard>` is one of `cyclone`, `flood`,
`landslide`, `seismic`, and `<cameraId>` matches a real camera sensor's `id` in that hazard's
seed fixture (`server/seed/fixtures/<hazard>.ts`, sensors with `kind: 'cctv'`).

Every clip is shown with a permanent "Archive footage" overlay, the camera's own id, and the
current scenario clock — it is never presented as a live stream, regardless of content.

## Camera ids as of this writing

Friendly ids only (`CAM-<place>-<number>`), never a raw UUID. At least 3 cameras per hazard, most
online — exactly one offline per hazard to show damage/outage during the exercise.

| Hazard | File to add |
|---|---|
| Cyclone | `public/cctv/cyclone/CAM-POR-01.mp4` (Porbandar Port — East Quay, **offline**), `public/cctv/cyclone/CAM-DWK-01.mp4` (Dwarka — NH 51 approach), `public/cctv/cyclone/CAM-JAM-01.mp4` (GG Hospital, Jamnagar — entrance) |
| Flood | `public/cctv/flood/CAM-PAS-01.mp4` (Pasighat — Siang bridge camera), `public/cctv/flood/CAM-SUB-01.mp4` (Subansiri crossing camera, **offline**), `public/cctv/flood/CAM-PAS-02.mp4` (General Hospital, Pasighat — entrance) |
| Landslide | `public/cctv/landslide/CAM-SEL-01.mp4` (NH-13 — Sela Pass approach), `public/cctv/landslide/CAM-BOM-01.mp4` (District Hospital, Bomdila — entrance), `public/cctv/landslide/CAM-DIR-01.mp4` (Suspension bridge near Dirang, **offline**) |
| Seismic | `public/cctv/seismic/CAM-ITN-01.mp4` (Itanagar market CCTV, **offline**), `public/cctv/seismic/CAM-NAH-01.mp4` (Naharlagun junction CCTV), `public/cctv/seismic/CAM-ITN-02.mp4` (Ramkrishna Mission Hospital, Itanagar — entrance) |

This table is a snapshot, not a live source — if a fixture changes, re-run
`grep -n "kind: 'cctv'" server/seed/fixtures/*.ts` to get the current real list. These ids were
renamed from the previous `s-cctv-N` placeholder scheme to the friendly `CAM-*` format — this
needs `npm run db:seed` to take effect in a running database (flagged, not run).
