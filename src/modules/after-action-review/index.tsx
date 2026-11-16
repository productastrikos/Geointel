import { useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { SourcePopover } from '../../components/ui/SourcePopover';
import { Tabs } from '../../components/ui/Primitives';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import Execution from './execution-analytics';
import Report from './report';
import Training from './training-readiness';

// L2 route segment -> screen. "report" is the real structured 8-section After-Action Report (brief
// Phase 7), built from the same real data the Analytics/Lessons tabs already derive.
const TAB_LABEL: Record<string, string> = {
  report: 'Report', analytics: 'Analytics', 'lessons-training': 'Lessons & training',
};

export default function AfterAction() {
  const { tab = 'analytics' } = useParams<{ tab: string }>();
  const navigate = useNavigate();

  return (
    <div className="page">
      <PageHeader
        title="After-Action Review"
        subtitle="What you are looking at: a plain-language review of how this response went, backed by the real response record — the Report tab for the full write-up, Analytics for the underlying charts, Lessons & training for what to do differently next time."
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
      {tab === 'report' && <Report />}
      {tab === 'analytics' && <Execution />}
      {tab === 'lessons-training' && <Training />}
    </div>
  );
}
