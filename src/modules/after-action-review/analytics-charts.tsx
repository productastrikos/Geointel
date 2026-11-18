import {
  ResponsiveContainer, BarChart, Bar, Cell, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceDot, LabelList,
} from 'recharts';
import type { AssistanceRequest } from '@shared';
import {
  useViz, axisTitle, TruncTick, ChartLegend, ChartEmpty, VizTooltip, CHART_MARGIN, niceScale, labelProps,
} from '../../components/charts/viz';

type Point = { label: string; value: number };

const HEIGHT = 300;
const CURSOR = { fill: 'rgba(128, 128, 128, 0.10)' };

/** 1. Average request-to-arrival time per district, coloured by how it compares with the planning target. */
const TARGET_H = 4;
const CRITICAL_H = 6;

export function ResponseTimeChart({ data }: { data: Point[] }) {
  const vz = useViz();
  if (data.length === 0) {
    return <ChartEmpty title="No completed missions yet" body="Average response time appears here, district by district, as soon as the first mission completes." />;
  }
  const colorOf = (v: number) => (v > CRITICAL_H ? vz.critical : v > TARGET_H ? vz.warning : vz.good);
  const { top, ticks } = niceScale(Math.max(CRITICAL_H, ...data.map((d) => d.value)), { whole: true });
  return (
    <>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <BarChart data={data} margin={{ ...CHART_MARGIN, bottom: 30, left: 18 }}>
          <CartesianGrid vertical={false} stroke={vz.grid} />
          <XAxis
            dataKey="label" interval={0} height={52} tickLine={false} axisLine={{ stroke: vz.axisLine }}
            tick={<TruncTick fill={vz.axisText} max={17} />} label={axisTitle('District', vz, 'x')}
          />
          <YAxis
            domain={[0, top]} ticks={ticks} tickLine={false} axisLine={false} width={52} allowDecimals={false}
            tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('Response time (hours)', vz, 'y')}
          />
          <Tooltip cursor={CURSOR} content={<VizTooltip vz={vz} format={(v) => `${v} h`} swatch={(r) => colorOf(Number(r.value))} />} />
          <ReferenceLine y={TARGET_H} stroke={vz.ref} strokeDasharray="5 4" strokeWidth={1.5} />
          <Bar dataKey="value" name="Avg response time" maxBarSize={56} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((d, i) => <Cell key={i} fill={colorOf(d.value)} />)}
            <LabelList dataKey="value" position="top" {...labelProps(vz)} formatter={(v: number) => `${v} h`} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <ChartLegend items={[
        { label: `≤ ${TARGET_H} h — within target`, color: vz.good },
        { label: `${TARGET_H}–${CRITICAL_H} h — over target`, color: vz.warning },
        { label: `> ${CRITICAL_H} h — critical delay`, color: vz.critical },
        { label: `Planning target (${TARGET_H} h)`, color: vz.ref, kind: 'dash' },
      ]} />
    </>
  );
}

/** 2. Field rescues completed per hour, with the peak called out. */
export function RescueRateChart({ data }: { data: Point[] }) {
  const vz = useViz();
  if (data.length === 0) {
    return <ChartEmpty title="No rescues recorded yet" body="The rescue rate appears here once field teams report their first extraction." />;
  }
  const peak = data.reduce((a, b) => (b.value > a.value ? b : a), data[0]);
  const rate = niceScale(peak.value, { whole: true });
  return (
    <>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <AreaChart data={data} margin={{ ...CHART_MARGIN, bottom: 30, left: 18 }}>
          <CartesianGrid vertical={false} stroke={vz.grid} />
          <XAxis
            dataKey="label" interval="preserveStartEnd" height={46} tickLine={false} axisLine={{ stroke: vz.axisLine }}
            tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('Hours since onset', vz, 'x')}
          />
          <YAxis
            domain={[0, rate.top]} ticks={rate.ticks} tickLine={false} axisLine={false} width={52} allowDecimals={false}
            tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('People rescued per hour', vz, 'y')}
          />
          <Tooltip content={<VizTooltip vz={vz} format={(v) => `${v} people / h`} />} />
          <Area
            type="monotone" dataKey="value" name="Rescues" stroke={vz.series} strokeWidth={2} fill={vz.seriesFill}
            dot={{ r: 3.5, fill: vz.series, stroke: vz.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false}
          />
          <ReferenceDot
            x={peak.label} y={peak.value} r={6} fill={vz.series} stroke={vz.surface} strokeWidth={2}
            label={{ value: `Peak: ${peak.value} / h`, position: 'top', fill: vz.value, fontSize: 11, fontWeight: 600 }}
          />
        </AreaChart>
      </ResponsiveContainer>
      <ChartLegend items={[{ label: 'Rescues completed per hour', color: vz.series, kind: 'line' }]} />
    </>
  );
}

/** 3. Cumulative share of the at-risk population evacuated against full evacuation. */
export function EvacuationChart({ data }: { data: Point[] }) {
  const vz = useViz();
  if (data.length === 0) {
    return <ChartEmpty title="No evacuations recorded yet" body="Cumulative evacuation progress appears here as villages are moved to safety." />;
  }
  return (
    <>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <AreaChart data={data} margin={{ ...CHART_MARGIN, bottom: 30, left: 18 }}>
          <CartesianGrid vertical={false} stroke={vz.grid} />
          <XAxis
            dataKey="label" interval="preserveStartEnd" height={46} tickLine={false} axisLine={{ stroke: vz.axisLine }}
            tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('Time (hours)', vz, 'x')}
          />
          <YAxis
            domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} width={52}
            tickFormatter={(v) => `${v}%`} tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('Population evacuated (%)', vz, 'y')}
          />
          <Tooltip content={<VizTooltip vz={vz} format={(v) => `${v}%`} />} />
          <ReferenceLine y={100} stroke={vz.ref} strokeDasharray="5 4" strokeWidth={1.5} />
          <Area
            type="monotone" dataKey="value" name="Evacuated (cumulative)" stroke={vz.series} strokeWidth={2} fill={vz.seriesFill}
            dot={{ r: 3.5, fill: vz.series, stroke: vz.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
      <ChartLegend items={[
        { label: 'Evacuated (cumulative %)', color: vz.series, kind: 'line' },
        { label: 'Full evacuation (100%)', color: vz.ref, kind: 'dash' },
      ]} />
    </>
  );
}

/** 4. Supplies delivered as a share of the plan — one bar per item (the planned side is always 100%, so
 * it is the reference line rather than a second bar of the same height everywhere). */
export function SuppliesChart({ data }: { data: { label: string; delivered: number; planned: number }[] }) {
  const vz = useViz();
  if (data.length === 0) {
    return <ChartEmpty title="No supply deliveries yet" body="Delivery against plan appears here once relief convoys start arriving." />;
  }
  const rows = data.map((d) => ({ label: d.label, value: d.planned > 0 ? Math.min(100, Math.round((100 * d.delivered) / d.planned)) : 0 }));
  const colorOf = (v: number) => (v >= 90 ? vz.good : v >= 60 ? vz.warning : vz.critical);
  return (
    <>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <BarChart data={rows} margin={{ ...CHART_MARGIN, bottom: 30, left: 18 }}>
          <CartesianGrid vertical={false} stroke={vz.grid} />
          <XAxis
            dataKey="label" interval={0} height={52} tickLine={false} axisLine={{ stroke: vz.axisLine }}
            tick={<TruncTick fill={vz.axisText} max={13} />} label={axisTitle('Supply item', vz, 'x')}
          />
          <YAxis
            domain={[0, 110]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} width={52}
            tickFormatter={(v) => `${v}%`} tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('Delivered (% of plan)', vz, 'y')}
          />
          <Tooltip cursor={CURSOR} content={<VizTooltip vz={vz} format={(v) => `${v}% of plan`} swatch={(r) => colorOf(Number(r.value))} />} />
          <ReferenceLine y={100} stroke={vz.ref} strokeDasharray="5 4" strokeWidth={1.5} />
          <Bar dataKey="value" name="Delivered" maxBarSize={56} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {rows.map((r, i) => <Cell key={i} fill={colorOf(r.value)} />)}
            <LabelList dataKey="value" position="top" {...labelProps(vz)} formatter={(v: number) => `${v}%`} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <ChartLegend items={[
        { label: '≥ 90% — on plan', color: vz.good },
        { label: '60–89% — behind plan', color: vz.warning },
        { label: '< 60% — critical shortfall', color: vz.critical },
        { label: 'Planned quantity (100%)', color: vz.ref, kind: 'dash' },
      ]} />
    </>
  );
}

/** 5. Where the assistance-request pipeline stands right now, grouped by what each stage means. */
const STAGES: { status: AssistanceRequest['status']; label: string; group: 'wait' | 'active' | 'done' | 'fail' }[] = [
  { status: 'requested', label: 'Awaiting', group: 'wait' },
  { status: 'approved', label: 'Approved', group: 'active' },
  { status: 'mobilising', label: 'Mobilising', group: 'active' },
  { status: 'deployed', label: 'On scene', group: 'done' },
  { status: 'completed', label: 'Completed', group: 'done' },
  { status: 'rejected', label: 'Rejected', group: 'fail' },
  { status: 'unavailable', label: 'No asset free', group: 'fail' },
];

export function RequestStatusChart({ requests }: { requests: AssistanceRequest[] }) {
  const vz = useViz();
  if (requests.length === 0) {
    return <ChartEmpty title="No assistance requests yet" body="The request pipeline appears here once incidents start raising requests for help." />;
  }
  const color = { wait: vz.warning, active: vz.series, done: vz.good, fail: vz.critical };
  const rows = STAGES.map((s) => ({ ...s, value: requests.filter((r) => r.status === s.status).length }));
  const { top, ticks } = niceScale(Math.max(...rows.map((r) => r.value)), { whole: true });
  return (
    <>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <BarChart data={rows} margin={{ ...CHART_MARGIN, bottom: 30, left: 18 }}>
          <CartesianGrid vertical={false} stroke={vz.grid} />
          <XAxis
            dataKey="label" interval={0} height={52} tickLine={false} axisLine={{ stroke: vz.axisLine }}
            tick={<TruncTick fill={vz.axisText} max={13} />} label={axisTitle('Request status', vz, 'x')}
          />
          <YAxis
            domain={[0, top]} ticks={ticks} allowDecimals={false} tickLine={false} axisLine={false} width={52}
            tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('Requests', vz, 'y')}
          />
          <Tooltip cursor={CURSOR} content={<VizTooltip vz={vz} format={(v) => `${v} request${v === 1 ? '' : 's'}`} swatch={(r) => color[r.group as keyof typeof color]} />} />
          <Bar dataKey="value" name="Requests" maxBarSize={56} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {rows.map((r, i) => <Cell key={i} fill={color[r.group]} />)}
            <LabelList dataKey="value" position="top" {...labelProps(vz)} formatter={(v: number) => (v > 0 ? v : '')} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <ChartLegend items={[
        { label: 'Awaiting decision', color: vz.warning },
        { label: 'In motion (approved, mobilising)', color: vz.series },
        { label: 'Delivered (on scene, completed)', color: vz.good },
        { label: 'Not fulfilled (rejected, no asset)', color: vz.critical },
      ]} />
    </>
  );
}

/** 6. Open inter-agency requests per agency — horizontal so long agency names stay readable. */
export function AgencyWorkloadChart({ data }: { data: Point[] }) {
  const vz = useViz();
  if (data.length === 0) {
    return <ChartEmpty title="No open requests" body="Every inter-agency request has been closed — nothing is waiting on an agency right now." />;
  }
  const rows = [...data].sort((a, b) => b.value - a.value);
  const { top, ticks } = niceScale(Math.max(...rows.map((r) => r.value)), { whole: true });
  return (
    <>
      <ResponsiveContainer width="100%" height={Math.max(HEIGHT, rows.length * 38 + 90)}>
        <BarChart data={rows} layout="vertical" margin={{ ...CHART_MARGIN, left: 12, right: 32, bottom: 30 }}>
          <CartesianGrid horizontal={false} stroke={vz.grid} />
          <XAxis
            type="number" domain={[0, top]} ticks={ticks} allowDecimals={false} tickLine={false} axisLine={{ stroke: vz.axisLine }}
            tick={{ fill: vz.axisText, fontSize: 11 }} label={axisTitle('Open inter-agency requests', vz, 'x')} height={46}
          />
          <YAxis
            type="category" dataKey="label" width={196} tickLine={false} axisLine={false} interval={0}
            tick={<TruncTick fill={vz.axisText} max={32} anchor="end" dy={4} dx={-4} />}
            label={{ ...axisTitle('Agency', vz, 'y'), offset: -2 }}
          />
          <Tooltip cursor={CURSOR} content={<VizTooltip vz={vz} format={(v) => `${v} open request${v === 1 ? '' : 's'}`} />} />
          <Bar dataKey="value" name="Open requests" fill={vz.series} maxBarSize={22} radius={[0, 4, 4, 0]} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" {...labelProps(vz)} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <ChartLegend items={[{ label: 'Open requests assigned to the agency', color: vz.series }]} />
    </>
  );
}
