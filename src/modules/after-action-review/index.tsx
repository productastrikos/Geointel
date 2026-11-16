import { useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { Tabs } from '../../components/ui/Primitives';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import Execution from './execution-analytics';
import Drawbacks from './drawbacks-gaps';
import Training from './training-readiness';

// L2 route segment -> existing screen. "report" currently shows Drawbacks & Gaps content as the
// nearest existing stand-in (brief Phase 7 builds the real structured report; that section's own
// item 5 is "Gaps and drawbacks", the closest match available today) — not the final design.
const TAB_LABEL: Record<string, string> = {
  report: 'Report', analytics: 'Analytics', 'lessons-training': 'Lessons & training',
};

export default function AfterAction() {
  const { tab = 'analytics' } = useParams<{ tab: string }>();
  const navigate = useNavigate();

  return (
    <div className="page">
      <PageHeader
        title="After-Action Review" subtitle="Report · Analytics · Lessons & training"
        actions={<SourcePopover sourceNames={['NDRF', 'District Disaster Management Authority (DDMA)']} label="After-Action Review" />}
      />
      <AttentionBanner module="after_action" />
      <AdvisoryStrip pageId="after-action" module="after_action" />
      <Tabs
        value={tab}
        onChange={(v) => navigate(`/after-action/${v}`)}
        options={[
          { value: 'report', label: TAB_LABEL.report },
          { value: 'analytics', label: TAB_LABEL.analytics },
          { value: 'lessons-training', label: TAB_LABEL['lessons-training'] },
        ]}
      />
      {tab === 'report' && <Drawbacks />}
      {tab === 'analytics' && <Execution />}
      {tab === 'lessons-training' && <Training />}
    </div>
  );
}
