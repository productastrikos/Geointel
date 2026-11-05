import { useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useScenario } from '../../api/queries';

const STEPS = ['Before', 'Impact', 'Response', 'Relief', 'Lessons'] as const;

export function PresentationOverlay() {
  const [step, setStep] = useState(0);
  const scenario = useScenario();
  const setPresentationMode = useStore((s) => s.setPresentationMode);

  const copy = [
    `Before: ${scenario.region} was placed on alert as ${scenario.hazard} risk rose. Early warnings and evacuation orders went out to the most exposed districts.`,
    `Impact: ${scenario.narrative}`,
    `Response: NDRF, the armed forces and state agencies deployed under the HADR doctrine — ${scenario.ndrfTeams.length} NDRF teams on the ground, ${scenario.assets.length} asset types tasked.`,
    `Relief: ${scenario.reliefProgress.reduce((a, r) => a + r.familiesReached, 0).toLocaleString('en-IN')} families reached so far, with shelters, water, food and medicines moving through staging areas and last-mile routes.`,
    `Lessons: ${scenario.gaps.length} operational gaps have been logged for this response — see the After-Action Review for what went wrong and what training follows.`,
  ];

  return (
    <div className="presentation-overlay">
      <div className="presentation-card">
        <div className="presentation-steps">
          {STEPS.map((s, i) => <span key={s} className={i < step ? 'done' : i === step ? 'on' : ''} />)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
          <h3 style={{ margin: 0, fontFamily: 'Lexend Deca', fontSize: 16 }}>{STEPS[step]}</h3>
          <button className="icon-btn sm" aria-label="Exit presentation mode" onClick={() => setPresentationMode(false)} type="button"><X size={14} /></button>
        </div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--app-text-muted)', margin: '0 0 14px' }}>{copy[step]}</p>
        <div className="btn-row" style={{ justifyContent: 'space-between' }}>
          <button className="app-control-btn btn-md" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))} type="button"><ArrowLeft size={14} /> Back</button>
          {step < STEPS.length - 1 ? (
            <button className="app-primary-btn btn-md" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))} type="button">Next <ArrowRight size={14} /></button>
          ) : (
            <button className="app-primary-btn btn-md" onClick={() => setPresentationMode(false)} type="button">Finish</button>
          )}
        </div>
      </div>
    </div>
  );
}
