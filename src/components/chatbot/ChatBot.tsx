import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Bot, MessageSquare, Send, X } from 'lucide-react';
import type { CoreTile, HazardHeaderTile } from '@simulation';
import type { HazardMode, NdrfTeam } from '@shared';
import { useStore } from '../../store/uiStore';
import { useScenario, useHazardTiles, useCoreTiles } from '../../api/queries';
import { useSimAlerts, useSimIncidents, useSimKpis } from '../../store/simulationStore';
import { hazardLabels } from '../../lib/hazardLabels';
import { isUrgentUnacknowledged } from '../../lib/alerts';

// ---------------------------------------------------------------------------
// Live context — the exact same sources the pages read, so an answer can never
// disagree with a card: WS-fed KPI dict, the SA core/hazard tiles, scenario fixtures.
// ---------------------------------------------------------------------------

interface Ctx {
  hazard: HazardMode;
  header?: HazardHeaderTile;
  tiles: Map<string, CoreTile>;
  kpis: Record<string, number>;
  teams: NdrfTeam[];
  shelterSites: number;
  urgentAlerts: number;
  openAlerts: number;
  openIncidents: number;
}

type Answer = (c: Ctx) => string;
interface Chip { id: string; label: string; match: RegExp; answer: Answer }

const n = (v: number) => Math.round(v).toLocaleString('en-IN');
const plural = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
const b = (s: string | number) => `**${s}**`;
const unavailable = (what: string, source: string) => `${what} isn't available yet — it comes from ${source}.`;

function field(c: Ctx, label: string): string | undefined {
  return c.header?.fields.find((f) => f.label === label)?.value;
}
function tile(c: Ctx, id: string): CoreTile | undefined { return c.tiles.get(id); }
function kpi(c: Ctx, key: string): number | undefined { return c.kpis[key]; }

const isDeployed = (t: NdrfTeam) => t.status === 'En-route' || t.status === 'On-site';

function teamsSentence(c: Ctx): string {
  const deployed = c.teams.filter(isDeployed);
  const onSite = c.teams.filter((t) => t.status === 'On-site').length;
  const enRoute = c.teams.filter((t) => t.status === 'En-route').length;
  const personnel = deployed.reduce((s, t) => s + t.strength, 0);
  return `${b(`${deployed.length} of ${c.teams.length} NDRF/SDRF teams`)} are deployed (${onSite} on site, ${enRoute} en route) with ${b(plural(personnel, 'personnel', 'personnel'))}`;
}
function rescuedSentence(c: Ctx): string {
  const rescued = kpi(c, 'people_rescued');
  const ops = kpi(c, 'active_rescue_operations');
  if (rescued === undefined) return 'The rescue count is still loading from the simulation.';
  return `Teams have rescued ${b(plural(rescued, 'person', 'people'))} so far${ops !== undefined ? ` across ${b(plural(ops, 'active rescue operation'))}` : ''}`;
}
function shelterSentence(c: Ctx): string {
  const t = tile(c, 'shelter_occupancy');
  if (!t) return unavailable('Shelter occupancy', 'the Situational Awareness core tiles');
  return `Relief camps are ${b(t.value)}${t.sub ? ` (${t.sub})` : ''}`;
}
function evacuatedSentence(c: Ctx): string {
  const e = kpi(c, 'people_evacuated');
  return e === undefined ? 'The evacuation count is still loading.' : `${b(plural(e, 'person', 'people'))} have been evacuated to safety`;
}

// ---------------------------------------------------------------------------
// The 4 suggested questions per hazard
// ---------------------------------------------------------------------------

const CHIPS: Record<HazardMode, Chip[]> = {
  flood: [
    {
      id: 'river', label: 'What is the river level vs the danger mark?', match: /river|gauge|danger|water level|flood level|peak/i,
      answer: (c) => {
        if (!c.header) return unavailable('River gauge data', 'the flood hazard strip');
        const gauges = c.header.fields.filter((f) => f.label !== 'Hours to expected peak');
        const peak = field(c, 'Hours to expected peak');
        return `${b(c.header.reason)} Gauges: ${gauges.map((g) => `${g.label} ${g.value}`).join('; ')}. ${peak === 'Past peak' || !peak ? 'The river is past its expected peak.' : `The river is expected to peak in ${b(peak)}.`} See the hazard strip on Situational Awareness.`;
      },
    },
    {
      id: 'camps', label: 'How many people are in relief camps?', match: /camp|shelter|relief centre|evacuat|displaced/i,
      answer: (c) => `${shelterSentence(c)}, and ${evacuatedSentence(c)}. There are ${b(plural(c.shelterSites, 'shelter site'))} on the map. See Resources & Assets and NDRF & Teams.`,
    },
    {
      id: 'calls', label: 'How many emergency calls have been received?', match: /call|helpline|112|distress/i,
      answer: (c) => {
        const t = tile(c, 'emergency_calls');
        if (!t) return unavailable('Emergency call volume', 'the Situational Awareness core tiles');
        return `${b(t.value)}, with ${b(t.sub ?? 'no unanswered calls')}. ${t.reason} See the Emergency calls button on Situational Awareness.`;
      },
    },
    {
      id: 'teams', label: 'How many NDRF teams are deployed and how many people rescued?', match: /ndrf|sdrf|team|rescue|rescued/i,
      answer: (c) => `${teamsSentence(c)}. ${rescuedSentence(c)}. See NDRF & Teams.`,
    },
  ],
  cyclone: [
    {
      id: 'landfall', label: 'When will the cyclone make landfall?', match: /landfall|wind|surge|category|track|storm|distance/i,
      answer: (c) => {
        if (!c.header) return unavailable('Storm data', 'the cyclone hazard strip');
        const hours = field(c, 'Hours to landfall');
        const dist = field(c, 'Distance to coast');
        const point = (field(c, 'Expected landfall point') ?? '').replace(/^Near/, 'near');
        const landfall = hours && hours !== 'Landfall occurred'
          ? `Landfall is expected in ${b(hours)} (${dist} from the coast) ${point}`
          : `The cyclone ${b('has made landfall')} ${point}`;
        const category = field(c, 'Category') ?? 'cyclone';
        const weakened = /^Landfall: (.+) → weakened to (.+)$/.exec(category);
        const strength = weakened
          ? `At landfall it was a ${b(weakened[1])}; it has since weakened to a ${b(weakened[2])}`
          : `It is a ${b(category)}`;
        return `${landfall}. ${strength}, with sustained winds of ${b(field(c, 'Max sustained wind') ?? 'n/a')} and a forecast storm surge of ${b(field(c, 'Forecast storm surge') ?? 'n/a')}. See the hazard strip on Situational Awareness.`;
      },
    },
    {
      id: 'evacuated', label: 'How many people have been evacuated?', match: /evacuat|moved|displaced|camp/i,
      answer: (c) => {
        const pct = kpi(c, 'evacuated_before_landfall');
        return `${evacuatedSentence(c)}${pct !== undefined ? `, which is ${b(`${Math.round(pct)}%`)} of the vulnerable coastal population` : ''}. ${shelterSentence(c)}. See NDRF & Teams.`;
      },
    },
    {
      id: 'fishermen', label: 'Are the fishermen and boats accounted for?', match: /fish|boat|sea|trawler/i,
      answer: (c) => {
        const pct = kpi(c, 'fishermen_accounted_for');
        const t = tile(c, 'fishing_boats_at_sea');
        if (pct === undefined && !t) return unavailable('Fishermen accounting', 'the cyclone KPIs');
        return `${pct !== undefined ? `${b(`${Math.round(pct)}%`)} of fishermen are accounted for. ` : ''}${t ? `Boats: ${b(t.value)}. ${t.reason}` : 'The boat-by-boat tally is shown only before landfall, while boats can still be at sea.'} See Situational Awareness.`;
      },
    },
    {
      id: 'shelters', label: 'What is the status of shelters and NDRF teams?', match: /ndrf|team|sdrf|rescue/i,
      answer: (c) => `${shelterSentence(c)}. ${teamsSentence(c)}. ${rescuedSentence(c)}. See Resources & Assets and NDRF & Teams.`,
    },
  ],
  landslide: [
    {
      id: 'rain', label: 'How much rain has fallen vs the alert level?', match: /rain|precip|mm|threshold|alert level|saturat/i,
      answer: (c) => {
        if (!c.header) return unavailable('Rainfall data', 'the landslide hazard strip');
        const compare = `${b(field(c, 'Last 72h') ?? 'n/a')} in the last 72 hours against an alert level of ${b(field(c, 'Alert level (72h)') ?? 'n/a')} (${field(c, 'Last 24h')} in the last 24 hours)`;
        return `${compare}. ${c.header.reason} See the hazard strip on Situational Awareness.`;
      },
    },
    {
      id: 'roads', label: 'How many roads are blocked and villages cut off?', match: /road|bridge|route|corridor|village|cut off|blocked|nh/i,
      answer: (c) => {
        const blocked = kpi(c, 'blocked_routes');
        const cut = kpi(c, 'villages_cut_off');
        if (blocked === undefined && cut === undefined) return unavailable('Road status', 'the Operations & Logistics KPIs');
        const corridors = tile(c, 'key_corridors_open');
        return `${blocked !== undefined ? `${b(plural(blocked, 'road or bridge', 'roads or bridges'))} ${blocked === 1 ? 'is' : 'are'} blocked or damaged` : 'Road status is loading'}${cut !== undefined ? ` and ${b(plural(cut, 'village'))} are cut off` : ''}.${corridors ? ` Key corridors: ${b(corridors.value)}.` : ''} See Operations & Logistics.`;
      },
    },
    {
      id: 'teams', label: 'How many teams are deployed and what is the airlift status?', match: /team|ndrf|sdrf|heli|airlift|sortie|air/i,
      answer: (c) => {
        const sorties = kpi(c, 'helicopter_sorties_vs_plan');
        const cap = tile(c, 'response_capacity');
        return `${teamsSentence(c)}. ${sorties !== undefined ? `Helicopter airlift has completed ${b(`${Math.round(sorties)}%`)} of the planned sorties` : 'Airlift progress is loading'}${cap ? `. Rescue assets ready: ${b(cap.value)} (${cap.sub})` : ''}. See NDRF & Teams and Operations & Logistics.`;
      },
    },
    {
      id: 'stock', label: 'How much relief stock is left?', match: /stock|supply|supplies|food|water|medic|fuel|cover|relief/i,
      answer: (c) => {
        const t = tile(c, 'relief_supplies_cover');
        const parts = [
          kpi(c, 'food_water_stock') !== undefined ? `food & water ${b(`${Math.round(kpi(c, 'food_water_stock')!)} days`)}` : '',
          kpi(c, 'medical_supplies_stock') !== undefined ? `medical ${b(`${Math.round(kpi(c, 'medical_supplies_stock')!)} days`)}` : '',
          kpi(c, 'fuel_stock_days') !== undefined ? `fuel ${b(`${Math.round(kpi(c, 'fuel_stock_days')!)} days`)}` : '',
        ].filter(Boolean);
        return `${t ? `The tightest single item is ${b(t.value)}. ` : ''}Days of cover shown on the Resources page: ${parts.join(', ') || 'still loading'}. See Resources & Assets.`;
      },
    },
  ],
  seismic: [
    {
      id: 'quake', label: 'What was the magnitude and how many aftershocks?', match: /magnitude|quake|earthquake|depth|epicent|aftershock|shock|richter/i,
      answer: (c) => {
        if (!c.header) return unavailable('Quake data', 'the seismic hazard strip');
        return `The main shock was ${b(field(c, 'Magnitude') ?? 'n/a')} at a depth of ${b(field(c, 'Depth') ?? 'n/a')}, epicentre ${field(c, 'Epicentre')}. Aftershocks recorded: ${b(field(c, 'Aftershocks') ?? 'none')}. Secondary hazards: ${field(c, 'Secondary hazards')?.toLowerCase()}. See the hazard strip on Situational Awareness.`;
      },
    },
    {
      id: 'buildings', label: 'How many buildings are damaged?', match: /building|structure|collapse|damage|tag|assess/i,
      answer: (c) => {
        const t = tile(c, 'buildings_damaged');
        if (!t) return unavailable('Building damage', 'the Situational Awareness hazard tiles');
        return `${b(t.value)}. ${t.reason} See Situational Awareness.`;
      },
    },
    {
      id: 'rescue', label: 'How many people have been rescued and are teams on site?', match: /rescue|trapped|usar|team|debris|search|ndrf|sdrf/i,
      answer: (c) => {
        const sites = tile(c, 'search_rescue_sites');
        return `${rescuedSentence(c)}. ${sites ? `Search & rescue sites: ${b(sites.value)} (${sites.sub}).` : ''} ${teamsSentence(c)}. See NDRF & Teams.`;
      },
    },
    {
      id: 'beds', label: 'How many hospital beds and shelters are available?', match: /hospital|bed|medical|shelter|camp|casualt/i,
      answer: (c) => {
        const beds = kpi(c, 'hospital_bed_availability');
        const med = tile(c, 'medical_capacity');
        return `${beds !== undefined ? `${b(plural(beds, 'hospital bed'))} are available` : 'Hospital bed availability is loading'}${med ? `; ${b(med.value)} functioning, ${med.sub}` : ''}. ${shelterSentence(c)}. See Resources & Assets.`;
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Hazard-independent questions typed as free text
// ---------------------------------------------------------------------------

const COMMON: { match: RegExp; answer: Answer }[] = [
  {
    match: /alert|warning|attention|critical/i,
    answer: (c) => `${b(plural(c.urgentAlerts, 'urgent alert'))} need acknowledging (critical or high, not yet acknowledged), out of ${b(plural(c.openAlerts, 'open alert'))} in total.${c.urgentAlerts > 6 ? ' The Alerts button on Situational Awareness lists the 6 most severe.' : ' See the Alerts button on Situational Awareness.'}`,
  },
  {
    match: /incident|emergenc(y|ies) event|open case/i,
    answer: (c) => `There ${c.openIncidents === 1 ? 'is' : 'are'} ${b(plural(c.openIncidents, 'open incident'))} right now. Click a marker on the Situational Awareness map to open its details.`,
  },
  {
    match: /call|helpline|112/i,
    answer: (c) => {
      const t = tile(c, 'emergency_calls');
      return t ? `${b(t.value)}, with ${b(t.sub ?? 'no unanswered calls')}. ${t.reason}` : unavailable('Emergency call volume', 'the Situational Awareness core tiles');
    },
  },
  { match: /shelter|camp|headroom|occupan/i, answer: (c) => `${shelterSentence(c)}. There are ${b(plural(c.shelterSites, 'shelter site'))} on the map.` },
  { match: /ndrf|sdrf|team|personnel|rescued/i, answer: (c) => `${teamsSentence(c)}. ${rescuedSentence(c)}.` },
  {
    match: /response time|how fast|average response/i,
    answer: (c) => {
      const t = tile(c, 'avg_response_time');
      return t ? `Average response time is ${b(t.value)}${t.sub ? ` (${t.sub})` : ''}. ${t.reason}` : unavailable('Response time', 'the Situational Awareness core tiles');
    },
  },
  {
    match: /capacity|asset|boat|helicopter|vehicle|readiness/i,
    answer: (c) => {
      const t = tile(c, 'response_capacity');
      return t ? `${b(t.value)} rescue assets are ready (${t.sub}). ${t.reason}` : unavailable('Asset readiness', 'the Situational Awareness core tiles');
    },
  },
];

// Generic KPI lookup — same live numbers the KPI cards show.
const KPI_LOOKUP: { key: string; label: string; unit?: string; page: string }[] = [
  { key: 'resources_deployed', label: 'Resources deployed', unit: '%', page: 'Resources & Assets' },
  { key: 'medical_supplies_stock', label: 'Medical supplies stock', unit: 'days', page: 'Resources & Assets' },
  { key: 'food_water_stock', label: 'Food & water stock', unit: 'days', page: 'Resources & Assets' },
  { key: 'fuel_stock_days', label: 'Fuel stock', unit: 'days', page: 'Resources & Assets' },
  { key: 'shelter_capacity_utilization', label: 'Shelter capacity utilization', unit: '%', page: 'Resources & Assets' },
  { key: 'equipment_readiness', label: 'Equipment readiness', unit: '%', page: 'Resources & Assets' },
  { key: 'hospital_bed_availability', label: 'Hospital beds available', unit: 'beds', page: 'Resources & Assets' },
  { key: 'active_rescue_operations', label: 'Active rescue operations', page: 'NDRF & Teams' },
  { key: 'people_rescued', label: 'People rescued', page: 'NDRF & Teams' },
  { key: 'people_evacuated', label: 'People evacuated', page: 'NDRF & Teams' },
  { key: 'average_response_time_ndrf', label: 'NDRF average response time', unit: 'minutes', page: 'NDRF & Teams' },
  { key: 'team_availability', label: 'Team availability', unit: '%', page: 'NDRF & Teams' },
  { key: 'team_duty_hours', label: 'Team duty hours', unit: 'hours', page: 'NDRF & Teams' },
  { key: 'relief_missions', label: 'Relief missions', page: 'Operations & Logistics' },
  { key: 'missions_completed', label: 'Missions completed', page: 'Operations & Logistics' },
  { key: 'average_delivery_time', label: 'Average delivery time', unit: 'hours', page: 'Operations & Logistics' },
  { key: 'blocked_routes', label: 'Blocked routes', page: 'Operations & Logistics' },
  { key: 'unmet_relief_requirements', label: 'Unmet relief requirements', unit: 'requests', page: 'Operations & Logistics' },
  { key: 'villages_cut_off', label: 'Villages cut off', page: 'Operations & Logistics' },
  { key: 'villages_reached_with_relief', label: 'Villages reached with relief', page: 'Operations & Logistics' },
  { key: 'helicopter_sorties_vs_plan', label: 'Helicopter sorties vs plan', unit: '%', page: 'Operations & Logistics' },
  { key: 'lifelines_restored', label: 'Lifelines restored', unit: '%', page: 'Operations & Logistics' },
  { key: 'interagency_requests_fulfilled', label: 'Inter-agency requests fulfilled', unit: '%', page: 'Operations & Logistics' },
  { key: 'total_missions_conducted', label: 'Total missions conducted', page: 'After-Action Review' },
  { key: 'mission_success_rate', label: 'Mission success rate', unit: '%', page: 'After-Action Review' },
  { key: 'rescue_success_rate', label: 'Rescue success rate', unit: '%', page: 'After-Action Review' },
  { key: 'relief_coverage', label: 'Relief coverage', unit: '%', page: 'After-Action Review' },
];

const STOP = new Set(['how', 'many', 'much', 'what', 'whats', 'is', 'are', 'the', 'of', 'in', 'and', 'a', 'an', 'to', 'for', 'we', 'have', 'has', 'do', 'does', 'right', 'now', 'current', 'currently', 'show', 'tell', 'me', 'about', 'there', 'on', 'at']);
const stem = (w: string) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w);
const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9& ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map(stem);

function kpiAnswer(query: string, c: Ctx): string | null {
  const q = new Set(tokens(query));
  let best: { entry: (typeof KPI_LOOKUP)[number]; score: number } | null = null;
  for (const entry of KPI_LOOKUP) {
    if (c.kpis[entry.key] === undefined) continue;
    const label = tokens(entry.label);
    const score = label.filter((w) => q.has(w)).length;
    if (score > 0 && (!best || score > best.score)) best = { entry, score };
  }
  if (!best || (best.score < 2 && tokens(best.entry.label).length > 2)) return null;
  const v = c.kpis[best.entry.key];
  const shown = Number.isInteger(v) ? n(v) : String(Math.round(v * 10) / 10);
  const value = best.entry.unit === '%' ? `${shown}%` : best.entry.unit ? `${shown} ${best.entry.unit}` : shown;
  return `${best.entry.label}: ${b(value)} right now. See ${best.entry.page}.`;
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

interface Msg { id: number; role: 'user' | 'bot' | 'note'; text: string }

function renderRich(text: string): ReactNode[] {
  return text.split('**').map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>));
}

export function ChatBot() {
  const hazard = useStore((s) => s.hazardMode);
  const scenario = useScenario();
  const { data: hazardTiles } = useHazardTiles(hazard);
  const { data: coreTiles } = useCoreTiles(hazard);
  const kpis = useSimKpis(hazard);
  const alerts = useSimAlerts(hazard);
  const incidents = useSimIncidents(hazard);

  const tiles = new Map<string, CoreTile>();
  for (const t of coreTiles ?? []) tiles.set(t.id, t);
  for (const t of hazardTiles?.tiles ?? []) tiles.set(t.id, t);
  const ctx: Ctx = {
    hazard, header: hazardTiles?.header, tiles, kpis, teams: scenario.ndrfTeams,
    shelterSites: scenario.settlements.filter((s) => s.kind === 'shelter' || s.kind === 'school-shelter').length,
    urgentAlerts: alerts.filter(isUrgentUnacknowledged).length,
    openAlerts: alerts.filter((a) => a.status !== 'resolved').length,
    openIncidents: incidents.filter((i) => i.status === 'open').length,
  };
  // Answers are computed when the reply lands, from the latest context — never a stale render's.
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const idRef = useRef(1);
  const greeting = (h: HazardMode): Msg => ({
    id: 0, role: 'bot',
    text: `Hi — I'm the live assistant for the **${hazardLabels[h]}** response. Every answer comes from the same live data as the pages. Pick a question or type your own.`,
  });
  const [messages, setMessages] = useState<Msg[]>(() => [greeting(hazard)]);
  const prevHazard = useRef(hazard);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (prevHazard.current === hazard) return;
    prevHazard.current = hazard;
    setMessages((m) => [...m, { id: idRef.current++, role: 'note', text: `Switched to the ${hazardLabels[hazard]} response — suggested questions updated.` }]);
  }, [hazard]);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages, typing, open]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const resolve = useCallback((query: string, chip?: Chip): string => {
    const c = ctxRef.current;
    if (chip) return chip.answer(c);
    const hit = CHIPS[c.hazard].find((x) => x.match.test(query)) ?? null;
    if (hit) return hit.answer(c);
    const common = COMMON.find((x) => x.match.test(query));
    if (common) return common.answer(c);
    const fromKpi = kpiAnswer(query, c);
    if (fromKpi) return fromKpi;
    return `I can answer questions about the ${hazardLabels[c.hazard]} response from live data — shelters, teams and rescues, alerts, incidents, supplies, roads and the figures on the KPI cards. Try one of the suggestions below.`;
  }, []);

  const ask = useCallback((text: string, chip?: Chip) => {
    const query = text.trim();
    if (!query || typing) return;
    setMessages((m) => [...m, { id: idRef.current++, role: 'user', text: query }]);
    setDraft('');
    setTyping(true);
    timer.current = setTimeout(() => {
      setMessages((m) => [...m, { id: idRef.current++, role: 'bot', text: resolve(query, chip) }]);
      setTyping(false);
    }, 550);
  }, [typing, resolve]);

  function onSubmit(e: FormEvent) { e.preventDefault(); ask(draft); }
  function onKeyDown(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false); }

  const asked = messages.some((m) => m.role === 'user');

  return (
    <>
      {open && (
        <div className="chatbot-panel" role="dialog" aria-label={`${hazardLabels[hazard]} assistant`} onKeyDown={onKeyDown}>
          <div className="chatbot-head">
            <span className="chatbot-avatar" aria-hidden="true"><Bot size={16} /></span>
            <div className="chatbot-titles">
              <span className="chatbot-title">{hazardLabels[hazard]} assistant</span>
              <span className="chatbot-sub"><span className="chatbot-live-dot" aria-hidden="true" />Live data · answers match the pages</span>
            </div>
            <button type="button" className="chatbot-close" onClick={() => setOpen(false)} aria-label="Close assistant">
              <X size={15} />
            </button>
          </div>

          <div className="chatbot-messages" ref={listRef} aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`chatbot-msg is-${m.role}`}>{renderRich(m.text)}</div>
            ))}
            {typing && <div className="chatbot-msg is-bot chatbot-typing" aria-label="Assistant is typing"><i /><i /><i /></div>}
            {!typing && (
              <div className="chatbot-chips">
                <div className="chatbot-chips-label">{asked ? 'Ask something else' : 'Suggested questions'}</div>
                {CHIPS[hazard].map((chip) => (
                  <button key={chip.id} type="button" className="chatbot-chip" onClick={() => ask(chip.label, chip)}>{chip.label}</button>
                ))}
              </div>
            )}
          </div>

          <form className="chatbot-form" onSubmit={onSubmit}>
            <input
              ref={inputRef} className="chatbot-input" value={draft} onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about this response…" aria-label="Type your question" maxLength={200}
            />
            <button type="submit" className="chatbot-send" aria-label="Send question" disabled={!draft.trim() || typing}><Send size={15} /></button>
          </form>
        </div>
      )}
      <button
        type="button"
        className="chatbot-fab"
        aria-label={open ? 'Close assistant' : 'Open assistant'}
        title="Ask the assistant"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={20} /> : <MessageSquare size={20} />}
      </button>
    </>
  );
}
