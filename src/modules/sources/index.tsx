import { useState } from 'react';
import { ExternalLink, ShieldAlert, Copy, Check } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel } from '../../components/ui/Primitives';
import { ProvenanceChip } from '../../components/kpi/badges';
import { useSources } from '../../api/queries';
import { useStore } from '../../store/uiStore';

type Provenance = 'live' | 'simulated';

interface SourceRow {
  hazard: string;
  dataset: string;
  feedsWhat: string;
  credit: string;
  provenance: Provenance;
  link?: string;
  note?: string;
}

const ALL_SOURCES: SourceRow[] = [
  // ── Flood ──────────────────────────────────────────────────────────────────
  { hazard: 'Flood', dataset: 'CWC river gauge network', feedsWhat: 'River level vs danger mark, discharge rate', credit: 'Central Water Commission', provenance: 'simulated', link: 'https://cwc.gov.in' },
  { hazard: 'Flood', dataset: 'NRSC / ISRO flood extent mapping', feedsWhat: 'Inundated area (km²), flood footprint layer', credit: 'National Remote Sensing Centre (ISRO)', provenance: 'simulated', link: 'https://nrsc.gov.in' },
  { hazard: 'Flood', dataset: 'DDMA district reports', feedsWhat: 'People affected, evacuated, shelter occupancy', credit: 'District Disaster Management Authority', provenance: 'simulated' },
  { hazard: 'Flood', dataset: 'NDRF HQ deployment tracker', feedsWhat: 'NDRF teams deployed, personnel count', credit: 'NDRF HQ', provenance: 'simulated', link: 'https://ndrf.gov.in' },
  { hazard: 'Flood', dataset: 'State Warehousing Corporation / IDRN', feedsWhat: 'Relief supply stock levels, cover days', credit: 'India Disaster Resource Network', provenance: 'simulated', link: 'https://idrn.gov.in' },
  { hazard: 'Flood', dataset: 'CCTV — CAM-01 Bomjir–Bizari Rd, Lower Dibang Valley', feedsWhat: 'Live camera feed, SA map marker', credit: 'Local video', provenance: 'simulated' },
  { hazard: 'Flood', dataset: 'CCTV — CAM-02 Siang riverbank', feedsWhat: 'Live camera feed, SA map marker', credit: 'Northeast Live', provenance: 'simulated' },
  { hazard: 'Flood', dataset: 'CCTV — CAM-03 Flash flood, town', feedsWhat: 'Live camera feed, SA map marker', credit: 'Social media', provenance: 'simulated' },
  { hazard: 'Flood', dataset: 'CCTV — CAM-04 Debris-laden river', feedsWhat: 'Live camera feed, SA map marker (behind More toggle)', credit: 'Arunachal365 News', provenance: 'simulated' },
  { hazard: 'Flood', dataset: 'IMD district rainfall normals — district wise rainfall normal.csv', feedsWhat: 'Rainfall % of normal for gauge strip (East Siang Jun–Sep: 3,008 mm normal; est. 143% for 2025)', credit: 'India Meteorological Department', provenance: 'simulated' },
  { hazard: 'Flood', dataset: 'IMD subdivision annual rainfall — rainfall in india 1901-2015.csv', feedsWhat: 'Historical annual rainfall comparison (Arunachal Pradesh, 1916–2015)', credit: 'India Meteorological Department', provenance: 'simulated' },
  { hazard: 'Flood', dataset: 'NASA GIBS · MODIS TrueColor 2025-06-01', feedsWhat: 'Satellite (NASA) base layer', credit: 'NASA GIBS / Terra MODIS', provenance: 'simulated', link: 'https://gibs.earthdata.nasa.gov' },
  { hazard: 'Flood', dataset: 'NASA GIBS · MODIS Flood 3-Day 2025-06-01', feedsWhat: 'Satellite (NASA) flood extent layer (MODIS_Combined_Flood_3-Day)', credit: 'NASA GIBS / MODIS', provenance: 'simulated', link: 'https://gibs.earthdata.nasa.gov' },
  { hazard: 'Flood', dataset: 'NASA GIBS · IMERG Rainfall 2025-05-31', feedsWhat: 'Satellite (NASA) precipitation layer', credit: 'NASA GIBS / GPM IMERG', provenance: 'simulated', link: 'https://gibs.earthdata.nasa.gov' },

  // ── Cyclone ────────────────────────────────────────────────────────────────
  { hazard: 'Cyclone', dataset: 'IMD Cyclone Warning Division', feedsWhat: 'Track, landfall estimate, wind speed, surge forecast', credit: 'India Meteorological Department', provenance: 'simulated', link: 'https://imd.gov.in' },
  { hazard: 'Cyclone', dataset: 'State Revenue Dept / DDMA', feedsWhat: 'Pre-landfall evacuations, shelter occupancy', credit: 'Gujarat DDMA', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'Fisheries Dept / Coast Guard', feedsWhat: 'Fishermen accounted for / missing at sea', credit: 'Indian Coast Guard', provenance: 'simulated', link: 'https://indiancoastguard.gov.in' },
  { hazard: 'Cyclone', dataset: 'SEOC emergency call log', feedsWhat: 'Emergency call volume, response rate', credit: 'State Emergency Operations Centre', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'IDRN / State Warehousing', feedsWhat: 'Relief supply stock levels', credit: 'India Disaster Resource Network', provenance: 'simulated', link: 'https://idrn.gov.in' },
  { hazard: 'Cyclone', dataset: 'CCTV — CAM-01 Gomti Ghat, Dwarka', feedsWhat: 'Live camera feed, SA map marker', credit: 'ANI / NDRF', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'CCTV — CAM-02 Mandvi, Kutch', feedsWhat: 'Live camera feed, SA map marker', credit: 'ANI / NDRF', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'CCTV — CAM-03 NDRF ops, Devbhumi Dwarka', feedsWhat: 'Live camera feed, SA map marker', credit: 'ANI / NDRF', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'CCTV — CAM-04 NDRF clearance, Dwarka', feedsWhat: 'Live camera feed, SA map marker (behind More toggle)', credit: 'ANI / NDRF', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'CCTV — CAM-05 Jakhau coast, Kutch', feedsWhat: 'Live camera feed, SA map marker (behind More toggle)', credit: 'ANI / NDRF', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'NASA GIBS · MODIS TrueColor 2023-06-15 (Biparjoy)', feedsWhat: 'Satellite (NASA) layer overlay', credit: 'NASA GIBS / Terra MODIS', provenance: 'simulated', link: 'https://gibs.earthdata.nasa.gov' },
  { hazard: 'Cyclone', dataset: 'Gujarat cyclone history — gujarat_cyclones.csv', feedsWhat: 'Gauge strip historical cyclone count (11 cyclones 1998–2023)', credit: 'IMD (compiled)', provenance: 'simulated' },
  { hazard: 'Cyclone', dataset: 'Biparjoy track data — gujarat_cyclone_tracks.csv', feedsWhat: 'BIPARJOY 2023 grade-coloured track on satellite layer (56 points, 6-h intervals, landfall Jakhau 15 Jun 2023)', credit: 'IMD (compiled)', provenance: 'simulated' },

  // ── Landslide ──────────────────────────────────────────────────────────────
  { hazard: 'Landslide', dataset: 'APSAC / SILAAS rainfall monitoring', feedsWhat: 'Rainfall vs threshold, landslide susceptibility', credit: 'Arunachal Pradesh Space Application Centre', provenance: 'simulated' },
  { hazard: 'Landslide', dataset: 'PWD / BRO road status', feedsWhat: 'Roads blocked, bridges damaged, clearance log', credit: 'Public Works Dept / Border Roads Organisation', provenance: 'simulated' },
  { hazard: 'Landslide', dataset: 'DDMA district reports', feedsWhat: 'Villages cut off, shelter occupancy, persons affected', credit: 'District Disaster Management Authority', provenance: 'simulated' },
  { hazard: 'Landslide', dataset: 'Air Force / NDRF aviation log', feedsWhat: 'Airlift sorties, helicopter deployment', credit: 'IAF / NDRF', provenance: 'simulated' },
  { hazard: 'Landslide', dataset: 'CCTV — CAM-01 Siji, Lower Siang', feedsWhat: 'Live camera feed, SA map marker', credit: '(no credit on file)', provenance: 'simulated' },
  { hazard: 'Landslide', dataset: 'CCTV — CAM-02 Dirang–Tawang Rd', feedsWhat: 'Live camera feed, SA map marker', credit: '@NikhilReports via X', provenance: 'simulated' },
  { hazard: 'Landslide', dataset: 'CCTV — CAM-03 Subansiri dam', feedsWhat: 'Live camera feed, SA map marker', credit: 'Social media', provenance: 'simulated' },
  { hazard: 'Landslide', dataset: 'NRSC/ISRO Landslide Atlas — NRSC_India_Landslide_State_Summary.csv', feedsWhat: 'Gauge strip (AP: 7,689 mapped landslides; Monsoon 2014: 2,904, 2017: 4,709, Event: 76)', credit: 'NRSC / ISRO', provenance: 'simulated' },

  // ── Seismic ────────────────────────────────────────────────────────────────
  { hazard: 'Seismic', dataset: 'National Centre for Seismology (NCS)', feedsWhat: 'Earthquake magnitude, depth, epicentre, aftershock count', credit: 'Ministry of Earth Sciences / NCS', provenance: 'simulated', link: 'https://seismo.gov.in' },
  { hazard: 'Seismic', dataset: 'Urban Local Bodies / District Engineers', feedsWhat: 'Red/yellow/green-tagged structures, collapse count', credit: 'State Urban Development Dept', provenance: 'simulated' },
  { hazard: 'Seismic', dataset: 'NDRF / SDRF deployment tracker', feedsWhat: 'Response capacity, teams on-site', credit: 'NDRF HQ / State SDRF', provenance: 'simulated', link: 'https://ndrf.gov.in' },
  { hazard: 'Seismic', dataset: 'SEOC emergency call log', feedsWhat: 'Emergency call volume, response rate', credit: 'State Emergency Operations Centre', provenance: 'simulated' },
  { hazard: 'Seismic', dataset: 'IDRN / State Warehousing', feedsWhat: 'Relief supply stock levels', credit: 'India Disaster Resource Network', provenance: 'simulated', link: 'https://idrn.gov.in' },
  { hazard: 'Seismic', dataset: 'CCTV — CAM-01 Yingkiong', feedsWhat: 'Live camera feed, SA map marker', credit: '@NikhilReports via X — simulated feed', provenance: 'simulated' },
  { hazard: 'Seismic', dataset: 'CCTV — CAM-02 Pangin (simulated)', feedsWhat: 'Live camera feed, SA map marker', credit: '(simulated — no real source)', provenance: 'simulated' },
  { hazard: 'Seismic', dataset: 'CCTV — CAM-03 Along (simulated)', feedsWhat: 'Camera feed (offline), SA map marker', credit: '(simulated — no real source)', provenance: 'simulated' },
  { hazard: 'Seismic', dataset: 'Historical earthquake database — data/raw/seismic/database.csv', feedsWhat: 'Historical epicentres on satellite layer (9 events M≥5.5, 1966–2009, lat 26.5–29.5°N, lon 91.5–96.5°E)', credit: 'USGS / NCS (compiled)', provenance: 'simulated' },
];

const HAZARDS = ['All', 'Flood', 'Cyclone', 'Landslide', 'Seismic'] as const;

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="icon-btn sm"
      aria-label="Copy link"
      title="Copy link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch { /* clipboard may be denied */ }
      }}
    >
      {copied ? <Check size={11} /> : <Copy size={11} />}
    </button>
  );
}

export default function Sources() {
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useSources(hazardMode);
  const [filter, setFilter] = useState<typeof HAZARDS[number]>('All');

  const rows = filter === 'All' ? ALL_SOURCES : ALL_SOURCES.filter((r) => r.hazard === filter);

  return (
    <div className="page">
      <PageHeader
        title="Sources"
        subtitle="Every dataset, feed and camera used in this simulation — what it feeds, who credits it, and whether it is live or simulated"
      />

      <Panel
        title="Data sources & credits"
        eyebrow={`${rows.length} entries${filter !== 'All' ? ` for ${filter}` : ' across all hazards'}`}
        actions={(
          <div style={{ display: 'flex', gap: 4 }}>
            {HAZARDS.map((h) => (
              <button
                key={h}
                type="button"
                className={filter === h ? 'app-primary-btn btn-sm' : 'app-ghost-btn btn-sm'}
                onClick={() => setFilter(h)}
              >
                {h}
              </button>
            ))}
          </div>
        )}
        flush
      >
        <div className="table-wrap">
          <table className="app-table sources-field-table compact">
            <colgroup>
              <col style={{ width: '8%' }} />
              <col style={{ width: '22%' }} />
              <col style={{ width: '25%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '15%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>Hazard</th>
                <th>Dataset / Feed</th>
                <th>Feeds what</th>
                <th>Source / Credit</th>
                <th>Provenance</th>
                <th>Link</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <tr key={i}>
                  <td style={{ fontSize: 11, fontWeight: 600, color: 'var(--app-text-muted)', whiteSpace: 'nowrap' }}>{row.hazard}</td>
                  <td style={{ fontWeight: 500, fontSize: 12 }}>
                    {row.dataset}
                    {row.note && <div style={{ fontSize: 10, color: 'var(--app-warning)', marginTop: 2 }}>{row.note}</div>}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--app-text-muted)' }}>{row.feedsWhat}</td>
                  <td style={{ fontSize: 11.5, color: 'var(--app-text-muted)' }}>{row.credit}</td>
                  <td><ProvenanceChip provenance={row.provenance} /></td>
                  <td>
                    {row.link ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <a href={row.link} target="_blank" rel="noreferrer" className="app-ghost-btn btn-sm" style={{ display: 'inline-flex', fontSize: 11 }}>
                          {hostnameOf(row.link)} <ExternalLink size={10} style={{ marginLeft: 3 }} />
                        </a>
                      </div>
                    ) : (
                      <span style={{ fontSize: 10, color: 'var(--app-text-faint)' }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Reference sources from API — keep existing panel */}
      {(data ?? []).length > 0 && (
        <Panel title="Reference sources" eyebrow="Agency portals and system endpoints" flush>
          <div className="table-wrap">
            <table className="app-table sources-agency-table">
              <colgroup>
                <col style={{ width: '22%' }} />
                <col style={{ width: '30%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '20%' }} />
              </colgroup>
              <thead><tr><th>Source</th><th>Provides</th><th>Method</th><th>Licence</th><th>Link</th></tr></thead>
              <tbody>
                {(data ?? []).map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 700 }}>{s.name}</td>
                    <td>{s.provides}</td>
                    <td><ProvenanceChip provenance={s.provenance} /></td>
                    <td style={{ color: 'var(--app-text-faint)', fontSize: 11, maxWidth: 220 }}>{s.licence}</td>
                    <td>
                      {!s.externalUrl ? (
                        <span style={{ color: 'var(--app-text-faint)', fontSize: 11 }}>No link on file</span>
                      ) : s.linkOk ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <a href={s.externalUrl} target="_blank" rel="noreferrer" className="app-ghost-btn btn-sm" style={{ display: 'inline-flex' }}>
                            {!s.verified && <ShieldAlert size={11} style={{ marginRight: 4, color: 'var(--app-warning)' }} />}
                            {hostnameOf(s.externalUrl)} <ExternalLink size={11} />
                          </a>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 11.5 }}>{hostnameOf(s.externalUrl)}</span>
                          <CopyButton text={s.externalUrl} />
                          <span style={{ color: 'var(--app-text-faint)', fontSize: 10 }}>Not confirmed</span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
