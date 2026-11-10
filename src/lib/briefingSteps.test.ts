import { describe, it, expect } from 'vitest';
import { buildBriefingSteps } from './briefingSteps';

describe('buildBriefingSteps', () => {
  it('scripts India overview -> Arunachal Pradesh -> Gujarat -> back to India overview (brief §11)', () => {
    const steps = buildBriefingSteps('flood');
    expect(steps.map((s) => s.mapView)).toEqual(['india', 'state', 'state', 'india']);
    expect(steps[1].hazard).toBe('flood');
    expect(steps[2].hazard).toBe('cyclone');
  });

  it('presents whichever Arunachal Pradesh hazard is already selected, never a hardcoded one', () => {
    expect(buildBriefingSteps('landslide')[1].hazard).toBe('landslide');
    expect(buildBriefingSteps('seismic')[1].hazard).toBe('seismic');
  });

  it('always ends by returning to the India overview, never on a state view', () => {
    const steps = buildBriefingSteps('flood');
    expect(steps[steps.length - 1].mapView).toBe('india');
  });
});
