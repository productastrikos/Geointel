import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Circle, CircleMarker, Tooltip } from 'react-leaflet';
import { ShieldCheck, Users2, UserRound, Siren, LifeBuoy, UserCheck, ListTodo, Timer, Gauge, Hourglass, HeartPulse, Clock, Mountain } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, StatusChip } from '../../components/ui/Primitives';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { MapPanel, LegendRow } from '../../components/map/MapPanel';
import { useScenario, useModuleKpis } from '../../api/queries';
import { useUpdateTeamStatus } from './queries';
import { useStore } from '../../store/uiStore';
import { useMapTokens } from '../../components/map/useMapTokens';
import { useCan } from '../../auth/authStore';
import { useSimNdrfPositions } from '../../store/simulationStore';
import { useAnimatedPosition } from '../../hooks/useAnimatedPosition';
import { getMapRegion } from '../../lib/mapRegions';
import type { NdrfTeam, LatLng } from '@shared';

/** Glides between the engine's per-tick positions instead of snapping — falls back to the team's
 * last REST-known position (e.g. before the first tick arrives). */
function NdrfTeamMarker({ team, livePos, color }: { team: NdrfTeam; livePos?: LatLng; color: string }) {
  const pos = useAnimatedPosition(livePos ?? team.pos, 900);
  return (
    <CircleMarker center={pos as any} radius={7} pathOptions={{ color, fillColor: color, fillOpacity: 0.9, weight: 2 }}>
      <Tooltip>{team.battalion} — {team.task}</Tooltip>
    </CircleMarker>
  );
}

const STAGES: NdrfTeam['status'][] = ['Assigned', 'En-route', 'On-site', 'Completed'];
const STAGE_TONE: Record<NdrfTeam['status'], 'info' | 'warning' | 'success' | 'neutral'> = {
  Assigned: 'info', 'En-route': 'warning', 'On-site': 'success', Completed: 'neutral',
};
const KPI_ICON: Record<string, any> = {
  teams_deployed: Users2, personnel_deployed: UserRound, active_rescue_operations: Siren,
  people_rescued: LifeBuoy, people_evacuated: UserCheck, rescue_missions_pending: ListTodo,
  average_response_time_ndrf: Timer, team_availability: Gauge,
  time_to_first_rescue: Hourglass, survivors_extracted: HeartPulse, team_duty_hours: Clock,
  stranded_travellers_rescued: Mountain,
};

export default function Ndrf() {
  const { section = 'teams' } = useParams<{ section: string }>();
  const scenario = useScenario();
  const theme = useStore((s) => s.theme);
  const mt = useMapTokens(theme);
  const hazardMode = useStore((s) => s.hazardMode);
  const updateStatus = useUpdateTeamStatus();
  const canDrag = useCan('updateTeamTask');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<NdrfTeam['status'] | null>(null);
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'ndrf');
  const ndrfPositions = useSimNdrfPositions(hazardMode);
  const region = getMapRegion(hazardMode);

  const teams = scenario.ndrfTeams;

  function moveTo(id: string, status: NdrfTeam['status']) {
    const team = teams.find((t) => t.id === id);
    if (!team || team.status === status) return;
    updateStatus.mutate({ teamId: id, status, hazard: hazardMode });
  }

  return (
    <div className="page">
      <PageHeader
        title="NDRF" subtitle="What you are looking at: National Disaster Response Force teams, where they are, and how they're tasked"
        actions={<SourcePopover sourceNames={['NDRF']} label="NDRF" />}
      />

      <AttentionBanner module="ndrf" />
      <AdvisoryStrip pageId="ndrf" module="ndrf" />

      <KpiRow kpis={moduleKpis ?? []} icons={KPI_ICON} defaultIcon={Users2} />

      {section === 'teams' && (
      <Panel title="NDRF deployment map" flush>
        <MapPanel
          center={scenario.center}
          zoom={scenario.zoom}
          bounds={region.bounds}
          minZoom={region.minZoom}
          fitTargets={teams.map((t) => t.pos)}
          height={480}
          titleText="NDRF battalions & response rings"
          legend={<>
            <LegendRow color={mt.accent} label="NDRF team" />
            <LegendRow color={mt.warning} label="Response-time ring" shape="ring" />
          </>}
        >
          {teams.map((t) => (
            <Circle key={t.id + '-ring'} center={t.pos as any} radius={t.responseHrs * 8000} pathOptions={{ color: mt.warning, weight: 1.25, fillOpacity: 0.04, dashArray: '4 4' }}>
              <Tooltip>Can reach in ~{t.responseHrs} hrs</Tooltip>
            </Circle>
          ))}
          {teams.map((t) => (
            <NdrfTeamMarker key={t.id} team={t} livePos={ndrfPositions[t.id]} color={mt.accent} />
          ))}
        </MapPanel>
      </Panel>
      )}

      {section === 'teams' && (
      <Panel title="Team cards" eyebrow="Composition, equipment and current task">
        <div className="grid-2">
          {teams.map((t) => (
            <div className="astk-panel" key={t.id}>
              <div className="panel-head">
                <div>
                  <div className="astk-eyebrow">{t.battalion}</div>
                  <h3 className="panel-title">{t.specialisation}</h3>
                </div>
                <StatusChip tone={STAGE_TONE[t.status]}>{t.status}</StatusChip>
              </div>
              <div style={{ fontSize: 12, color: 'var(--app-text-muted)', marginBottom: 8 }}>{t.task}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {t.equipment.map((e) => <span className="status-chip status-chip-neutral" key={e}>{e}</span>)}
              </div>
              <div className="kv">
                <dt>Strength</dt><dd>{t.strength} personnel</dd>
                <dt>Response time</dt><dd>~{t.responseHrs} hrs</dd>
                <dt>Rescues</dt><dd>{t.rescues}</dd>
              </div>
            </div>
          ))}
        </div>
      </Panel>
      )}

      {section === 'deployments' && (
      <Panel
        title="Task assignment board"
        eyebrow={canDrag ? 'Drag a card to another column, or click to advance' : 'Read-only — your role cannot update team tasks'}
      >
        <div className="kanban-cols">
          {STAGES.map((stage) => (
            <div
              className={`kanban-col ${dragOverStage === stage ? 'is-drop-target' : ''}`}
              key={stage}
              onDragOver={(e) => { if (canDrag) { e.preventDefault(); setDragOverStage(stage); } }}
              onDragLeave={() => setDragOverStage((s) => (s === stage ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverStage(null);
                if (canDrag && dragId) moveTo(dragId, stage);
                setDragId(null);
              }}
            >
              <div className="kanban-col-head">{stage} <span>{teams.filter((t) => t.status === stage).length}</span></div>
              {teams.filter((t) => t.status === stage).map((t) => (
                <div
                  className="kanban-card"
                  key={t.id}
                  draggable={canDrag}
                  onDragStart={() => setDragId(t.id)}
                  onDragEnd={() => setDragId(null)}
                  onClick={() => canDrag && moveTo(t.id, STAGES[Math.min(STAGES.length - 1, STAGES.indexOf(t.status) + 1)])}
                  title={canDrag ? 'Drag to another column, or click to advance' : undefined}
                  style={{ cursor: canDrag ? 'grab' : 'default', opacity: updateStatus.isPending && updateStatus.variables?.teamId === t.id ? 0.5 : 1 }}
                >
                  <strong style={{ fontSize: 12 }}>{t.battalion}</strong>
                  <div style={{ fontSize: 11, color: 'var(--app-text-faint)', marginTop: 2 }}>{t.task}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Panel>
      )}

      {section === 'teams' && (
      <Panel title="Tri-service HADR coordination" eyebrow="Army · Navy · Air Force · Coast Guard · SDRF · Police · Home Guards · Fire · Health · Civil Admin" flush>
        <div className="table-wrap">
          <table className="app-table">
            <thead><tr><th>Agency</th><th>Role</th><th>Current tasks</th><th>Liaison</th></tr></thead>
            <tbody>
              {scenario.agencies.map((a) => (
                <tr key={a.name}>
                  <td style={{ fontWeight: 700 }}><ShieldCheck size={12} style={{ marginRight: 6, color: 'var(--app-accent)' }} />{a.name}</td>
                  <td>{a.role}</td>
                  <td>{a.tasks}</td>
                  <td style={{ color: 'var(--app-text-faint)' }}>{a.liaison}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      )}

      {section === 'teams' && (
      <Panel title="Team roster" eyebrow="Every battalion, its current task and status">
        <div className="table-wrap">
          <table className="app-table compact">
            <thead>
              <tr>
                <th>Battalion</th><th>Strength</th><th>Specialisation</th><th>Task</th><th>Status</th>
                <th>Location</th><th>Assigned incident</th><th>ETA</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 700 }}>{t.battalion}</td>
                  <td className="numeric">{t.strength}</td>
                  <td>{t.specialisation}</td>
                  <td>{t.task}</td>
                  <td><StatusChip tone={STAGE_TONE[t.status]}>{t.status}</StatusChip></td>
                  <td style={{ fontSize: 11, color: 'var(--app-text-faint)' }}>{t.pos[0].toFixed(2)}, {t.pos[1].toFixed(2)}</td>
                  <td>{t.assignedIncidentId ?? '—'}</td>
                  <td>{t.etaHours !== undefined ? `${t.etaHours}h` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      )}

      {section === 'deployments' && (
      <Panel title="Active deployments" eyebrow="Pending rescue missions, routine dispatches and tasked assistance requests">
        <div className="sub-h">Rescue missions pending</div>
        <OperationalInsightsTable hazard={hazardMode} kind="pending_rescue_mission" title="Rescue Missions Pending" />
        <div className="sub-h">Active routine dispatch missions</div>
        <OperationalInsightsTable hazard={hazardMode} kind="routine_mission" title="Active Routine Missions" />
        <div className="sub-h">Assistance requests tasked to NDRF/SDRF &amp; assets</div>
        <OperationalInsightsTable hazard={hazardMode} kind="assistance_request" title="Assistance Requests" />
      </Panel>
      )}
    </div>
  );
}
