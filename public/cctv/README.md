# CCTV clips — what to add and where

The CCTV camera layer (any hazard → map → "CCTV cameras" layer → click a camera marker) plays a
real clip if one exists here, and shows an honest "Feed not connected" placeholder otherwise. No
clips are bundled with the repo — this is real footage you supply, never generated, scraped or
faked.

## Where to put a clip

`public/cctv/<hazard>/<cameraId>.mp4`, where `<hazard>` is one of `cyclone`, `flood`,
`landslide`, `seismic`, and `<cameraId>` matches a real camera sensor's `id` in that hazard's
seed fixture (`server/seed/fixtures/<hazard>.ts`, sensors with `kind: 'cctv'`).

Every clip is shown with a permanent "Recorded footage" overlay and timestamp — it is never
presented as a live stream, regardless of content.

## Camera ids as of this writing

| Hazard | File to add |
|---|---|
| Cyclone | `public/cctv/cyclone/s-cctv-1.mp4` (Porbandar port) |
| Flood | `public/cctv/flood/s-cctv-1.mp4` (Pasighat — Siang bridge), `public/cctv/flood/s-cctv-2.mp4` (Subansiri crossing) |
| Landslide | `public/cctv/landslide/s-cctv-1.mp4` (NH-13 — Sela Pass approach) |
| Seismic | `public/cctv/seismic/s-cctv-1.mp4` (Itanagar market), `public/cctv/seismic/s-cctv-2.mp4` (Naharlagun junction) |

This table is a snapshot, not a live source — if a fixture changes, re-run
`grep -n "kind: 'cctv'" server/seed/fixtures/*.ts` to get the current real list.
