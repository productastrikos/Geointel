import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShieldCheck, Users2, UserRound, Siren, LifeBuoy, UserCheck, ListTodo, Timer, Gauge, Hourglass, HeartPulse, Clock, Mountain, Map } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel, StatusChip } from '../../components/ui/Primitives';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { KpiRow } from '../../components/kpi/KpiRow';
import { OperationalInsightsTable } from '../../components/tables/OperationalInsightsTable';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import { useScenario, useModuleKpis } from '../../api/queries';
import { partitionKpis } from '../../lib/kpiTiers';
import { useUpdateTeamStatus } from './queries';
import { useStore } from '../../store/uiStore';
import { useCan } from '../../auth/authStore';
import type { NdrfTeam } from '@shared';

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
  const hazardMode = useStore((s) => s.hazardMode);
  const navigate = useNavigate();
  const updateStatus = useUpdateTeamStatus();
  const canDrag = useCan('updateTeamTask');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<NdrfTeam['status'] | null>(null);
  const { data: moduleKpis } = useModuleKpis(hazardMode, 'ndrf');
  const { headline: headlineKpis, operational: operationalKpis } = partitionKpis(moduleKpis ?? [], 999);

  const teams = scenario.ndrfTeams;
  const deployed = teams.filter((t) => t.status === 'En-route' || t.status === 'On-site');
  const totalPersonnel = teams.reduce((s, t) => s + t.strength, 0);
  const deployedPersonnel = deployed.reduce((s, t) => s + t.strength, 0);

  function moveTo(id: string, status: NdrfTeam['status']) {
    const team = teams.find((t) => t.id === id);
    if (!team || team.status === status) return;
    updateStatus.mutate({ teamId: id, status, hazard: hazardMode });
  }

  return (
    <div className="page">
      <PageHeader
        title="NDRF" subtitle="National Disaster Response Force teams, tasking and coordination"
        actions={(
          <>
            <button type="button" className="app-control-btn btn-sm" onClick={() => navigate('/situational-awareness?preset=ndrf-deployment')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Map size={12} /> View on map</button>
            <SourcePopover sourceNames={['NDRF']} label="NDRF" />
          </>
        )}
      />

      <AttentionBanner module="ndrf" />
      <div className="mission-summary-strip">
        <div className="mission-stat"><span className="mission-stat-value astk-numeric">{deployed.length}</span><span className="mission-stat-label">Teams deployed</span></div>
        <div className="mission-stat"><span className="mission-stat-value astk-numeric">{deployedPersonnel}</span><span className="mission-stat-label">Personnel</span></div>
        <div className="mission-stat"><span className="mission-stat-value astk-numeric">{teams.reduce((s, t) => s + (t.rescues ?? 0), 0)}</span><span className="mission-stat-label">Rescues completed</span></div>
        <div className="mission-stat"><span className="mission-stat-value astk-numeric">{moduleKpis?.find((k) => k.id === 'active_rescue_operations')?.value ?? teams.filter((t) => t.status === 'On-site').length}</span><span className="mission-stat-label">Active missions</span></div>
      </div>

      <div className="page-ops-wrap">
        <div className="ops-main-col">
          <KpiRow kpis={headlineKpis} icons={KPI_ICON} defaultIcon={Users2} headlineCount={999} />

      {section === 'teams' && (
      <Panel title="Team cards" eyebrow="Composition, equipment and current task">
        <div className="grid-3">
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
                <dt>Response time</dt><dd>~{Number(t.responseHrs).toFixed(1)} hrs</dd>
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
      <details className="collapsible-section">
        <summary className="collapsible-section-head" style={{ display:'flex', alignItems:'center', gap:8, listStyle:'none', cursor:'pointer' }}>
          <span className="collapsible-section-title">Team roster</span>
          <span className="collapsible-section-count">{teams.length} battalions</span>
        </summary>
        <div className="collapsible-section-body">
          <div className="table-wrap">
            <table className="app-table compact">
              <thead><tr><th>Battalion</th><th>Strength</th><th>Specialisation</th><th>Task</th><th>Status</th><th>ETA</th></tr></thead>
              <tbody>
                {teams.map((t) => (
                  <tr key={t.id}>
                    <td style={{ fontWeight: 700 }}>{t.battalion}</td>
                    <td className="numeric">{t.strength}</td>
                    <td>{t.specialisation}</td>
                    <td>{t.task}</td>
                    <td><StatusChip tone={STAGE_TONE[t.status]}>{t.status}</StatusChip></td>
                    <td>{t.etaHours !== undefined ? `${Number(t.etaHours).toFixed(1)}h` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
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

        {operationalKpis.length > 0 && (
          <div className="ops-counts-col" style={{ alignSelf: 'flex-start' }}>
            <div className="astk-panel">
              {operationalKpis.map((k) => (
                <div className="ops-stat-item" key={k.id}>
                  <span className="ops-stat-value astk-numeric">{k.value}</span>
                  <span className="ops-stat-label">{k.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
