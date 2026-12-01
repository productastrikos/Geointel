import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { HazardSwitcher } from './HazardSwitcher';
import { useStore } from '../../store/uiStore';
import { ToastStack } from '../ui/Toasts';
import { KpiDrawer } from '../kpi/KpiDrawer';
import { TileDrawer } from '../kpi/TileDrawer';
import { PreviewDrawer } from '../kpi/PreviewDrawer';
import { DocumentStudio } from '../studio/DocumentStudio';
import { AlertDrawer } from '../alerts/AlertDrawer';
import { AlertsOverviewPanel } from '../alerts/AlertsOverviewPanel';
import { IncidentDrawer } from '../incidents/IncidentDrawer';
import { AreaBriefDrawer } from '../map/AreaBriefDrawer';
import { RequestAssistanceForm } from '../incidents/RequestAssistanceForm';
import { PresentationOverlay } from './PresentationMode';
import { ScenarioBoundary } from './ScenarioBoundary';
import { useLiveUpdates } from '../../hooks/useLiveUpdates';
import { ChatBot } from '../chatbot/ChatBot';
import { PlanApprovalNotice } from '../response-plan/PlanApprovalNotice';
import { PlanTrackerDock } from '../response-plan/PlanTrackerDock';
import { AgencyAcceptNotice } from '../response-plan/AgencyAcceptNotice';
import { AssetApprovalNotice } from '../resources/AssetApprovalNotice';

export function Shell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const presentationMode = useStore((s) => s.presentationMode);
  const kpiOpen = useStore((s) => s.kpiOpen);
  const previewOpen = useStore((s) => s.previewOpen);
  const studioOpen = useStore((s) => s.studioOpen);
  const closeKpi = useStore((s) => s.closeKpi);
  const closePreview = useStore((s) => s.closePreview);
  const hazardMode = useStore((s) => s.hazardMode);
  const togglePresenterMode = useStore((s) => s.togglePresenterMode);
  useLiveUpdates(hazardMode);

  // Presenter mode shortcut (brief §8) — Ctrl+Shift+P, mirrors the URL ?presenter=1 flag read at
  // store init; both just flip the same persisted flag.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePresenterMode();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePresenterMode]);

  return (
    <div className={`app-shell ${presentationMode ? 'presentation-mode' : ''}`}>
      <ScenarioBoundary>
        <Header onToggleMobile={() => setMobileOpen(true)} />
        <div className="hazard-bar">
          <span className="hazard-bar-label">Hazard mode</span>
          <HazardSwitcher />
        </div>
        <div className="app-body">
          <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
          <main className="app-main">
            <Outlet />
          </main>
        </div>

        {kpiOpen && <KpiDrawer k={kpiOpen} onClose={closeKpi} />}
        {!kpiOpen && previewOpen && <PreviewDrawer spec={previewOpen} onClose={closePreview} />}
        {studioOpen && <DocumentStudio />}
        <AlertDrawer />
        <TileDrawer />
        <AlertsOverviewPanel />
        <IncidentDrawer />
        <AreaBriefDrawer />
        <RequestAssistanceForm />
        <PlanApprovalNotice />
        <AssetApprovalNotice />
        <AgencyAcceptNotice />
        <PlanTrackerDock />
        {presentationMode && <PresentationOverlay />}
        <ChatBot />
      </ScenarioBoundary>
      <ToastStack />
    </div>
  );
}
