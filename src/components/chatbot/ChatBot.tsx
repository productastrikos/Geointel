import { useState } from 'react';
import { MessageSquare, X, ChevronDown, ChevronUp } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useScenario, useHazardTiles, useCoreTiles } from '../../api/queries';
import { useSimAlerts, useSimIncidents } from '../../store/simulationStore';
import { isUrgentUnacknowledged } from '../../lib/alerts';
import type { HazardMode } from '@shared';

interface QA { q: string; answer: () => string }

function useChatQA(hazard: HazardMode): QA[] {
  const scenario = useScenario();
  const { data: hazardTiles } = useHazardTiles(hazard);
  const { data: coreTiles } = useCoreTiles(hazard);
  const alerts = useSimAlerts(hazard);
  const incidents = useSimIncidents(hazard);

  const fields = hazardTiles?.header?.fields ?? [];
  const tiles = coreTiles ?? [];
  const urgentAlerts = alerts.filter(isUrgentUnacknowledged).length;
  const openIncidents = incidents.filter((i) => i.status === 'open').length;
  const ndrfTotal = scenario.ndrfTeams.length;
  const ndrfDeployed = scenario.ndrfTeams.filter((t) => t.status === 'En-route' || t.status === 'On-site').length;
  const calls = scenario.emergencyCalls ?? [];
  const roads = scenario.roads ?? [];

  function tileVal(id: string) {
    return tiles.find((t) => t.id === id)?.value ?? '—';
  }
  function fieldVal(keyword: string) {
    return fields.find((f) => f.label.toLowerCase().includes(keyword.toLowerCase()))?.value ?? '—';
  }

  const QAS: Record<HazardMode, QA[]> = {
    flood: [
      {
        q: 'How many people are in shelters right now?',
        answer: () => `Shelter occupancy is currently ${tileVal('shelter_occupancy')}. ${scenario.settlements.filter((s) => s.kind === 'shelter' || s.kind === 'school-shelter').length} shelter sites are active across the flood zone.`,
      },
      {
        q: 'What is the river level vs danger mark?',
        answer: () => {
          const vals = fields.slice(0, 3).map((f) => `${f.label}: ${f.value}`).join('; ');
          return vals || 'River gauge data loading — check the Hazard Strip at the top of the SA page.';
        },
      },
      {
        q: 'How many emergency calls have been received?',
        answer: () => `${calls.length} calls logged; ${calls.filter((c) => c.answered).length} answered. Average response time: ${tileVal('avg_response_time')}.`,
      },
      {
        q: 'How many NDRF / SDRF teams are deployed?',
        answer: () => `${ndrfDeployed} of ${ndrfTotal} NDRF/SDRF teams are actively deployed. ${openIncidents} open incidents in the field. Response capacity: ${tileVal('response_capacity')}.`,
      },
    ],
    cyclone: [
      {
        q: 'When is landfall expected?',
        answer: () => fieldVal('landfall') !== '—' ? `Landfall: ${fieldVal('landfall')}` : 'IMD track places landfall within 18–24 hours. See the Hazard Strip for the latest update.',
      },
      {
        q: 'How many people have been evacuated?',
        answer: () => `Shelter occupancy: ${tileVal('shelter_occupancy')}. Inter-agency requests in flight: ${tileVal('interagency_requests')}.`,
      },
      {
        q: 'What is current wind speed / surge estimate?',
        answer: () => {
          const wind = fieldVal('wind');
          const surge = fieldVal('surge');
          if (wind !== '—' || surge !== '—') return `Wind: ${wind}; Storm surge: ${surge}.`;
          return fields.map((f) => `${f.label}: ${f.value}`).join('; ') || 'Wind/surge data loading.';
        },
      },
      {
        q: 'How many emergency calls have come in?',
        answer: () => `${calls.length} calls; ${calls.filter((c) => c.answered).length} answered. ${urgentAlerts} active critical/high alerts need attention.`,
      },
    ],
    landslide: [
      {
        q: 'How many roads and bridges are blocked?',
        answer: () => `${roads.filter((r) => r.status === 'blocked').length} roads/bridges blocked. ${roads.filter((r) => r.status === 'damaged').length} damaged. Relief supplies cover: ${tileVal('relief_supplies_cover')}.`,
      },
      {
        q: 'How many villages are cut off?',
        answer: () => fieldVal('cut') !== '—' ? `${fieldVal('cut')} (from hazard strip)` : `${openIncidents} active incidents, check the map for blocked-off settlements. Shelter occupancy: ${tileVal('shelter_occupancy')}.`,
      },
      {
        q: 'What is the cumulative rainfall?',
        answer: () => {
          const rain = fieldVal('rain');
          return rain !== '—' ? `Cumulative rainfall: ${rain}` : fields.map((f) => `${f.label}: ${f.value}`).slice(0, 2).join('; ') || 'Rainfall sensor data loading.';
        },
      },
      {
        q: 'How many teams are deployed?',
        answer: () => `${ndrfDeployed} NDRF/SDRF teams deployed (${ndrfTotal} total). ${scenario.movingAssets.filter((m) => m.kind === 'team').length} ground teams active. ${urgentAlerts} alerts open.`,
      },
    ],
    seismic: [
      {
        q: 'What was the main earthquake magnitude?',
        answer: () => {
          const mw = fieldVal('mw') !== '—' ? fieldVal('mw') : fieldVal('magnitude');
          return mw !== '—' ? `Main shock: ${mw}` : fields[0] ? `${fields[0].label}: ${fields[0].value}` : 'Magnitude data loading.';
        },
      },
      {
        q: 'How many aftershocks have been recorded?',
        answer: () => {
          const after = fieldVal('aftershock');
          return after !== '—' ? `Aftershocks: ${after}` : `Emergency calls logged: ${calls.length}. Check the Hazard Strip for aftershock count.`;
        },
      },
      {
        q: 'How many buildings are red-tagged?',
        answer: () => {
          const red = fieldVal('red');
          return red !== '—' ? `Red-tagged structures: ${red}` : `Open incidents (structural): ${openIncidents}. Response capacity: ${tileVal('response_capacity')}.`;
        },
      },
      {
        q: 'How many emergency calls have been received?',
        answer: () => `${calls.length} calls; ${calls.filter((c) => c.answered).length} answered. ${urgentAlerts} active critical/high alerts. Avg response time: ${tileVal('avg_response_time')}.`,
      },
    ],
  };

  return QAS[hazard];
}

function QAItem({ qa }: { qa: QA }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`chatbot-qa${open ? ' is-open' : ''}`}>
      <button type="button" className="chatbot-q" onClick={() => setOpen((v) => !v)}>
        <span>{qa.q}</span>
        {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>
      {open && <div className="chatbot-a">{qa.answer()}</div>}
    </div>
  );
}

export function ChatBot() {
  const hazard = useStore((s) => s.hazardMode);
  const [open, setOpen] = useState(false);
  const qas = useChatQA(hazard);

  return (
    <>
      {open && (
        <div className="chatbot-panel">
          <div className="chatbot-head">
            <span className="chatbot-title">Quick answers — live data</span>
            <button type="button" className="chatbot-close" onClick={() => setOpen(false)} aria-label="Close chatbot">
              <X size={14} />
            </button>
          </div>
          <div className="chatbot-body">
            <div className="chatbot-hint">Select a question to see the current answer from the simulation store.</div>
            {qas.map((qa) => <QAItem key={qa.q} qa={qa} />)}
          </div>
        </div>
      )}
      <button
        type="button"
        className="chatbot-fab"
        aria-label="Open quick answers"
        title="Quick answers"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={20} /> : <MessageSquare size={20} />}
      </button>
    </>
  );
}
