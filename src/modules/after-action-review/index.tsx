import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { Tabs } from '../../components/ui/Primitives';
import { AdvisoryStrip } from '../../components/advisory/AdvisoryStrip';
import { AttentionBanner } from '../../components/alerts/AttentionBanner';
import Execution from './execution-analytics';
import Drawbacks from './drawbacks-gaps';
import Training from './training-readiness';

export default function AfterAction() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'execution';

  return (
    <div className="page">
      <PageHeader title="After-Action Review" subtitle="Execution & post-analytics · Drawbacks & gaps · Training & readiness" />
      <AttentionBanner module="after_action" />
      <AdvisoryStrip pageId="after-action" module="after_action" />
      <Tabs
        value={tab}
        onChange={(v) => setParams({ tab: v })}
        options={[
          { value: 'execution', label: 'Execution & Post-Analytics' },
          { value: 'drawbacks', label: 'Drawbacks & Gaps' },
          { value: 'training', label: 'Training & Readiness' },
        ]}
      />
      {tab === 'execution' && <Execution />}
      {tab === 'drawbacks' && <Drawbacks />}
      {tab === 'training' && <Training />}
    </div>
  );
}
