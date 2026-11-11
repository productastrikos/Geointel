import { describe, it, expect } from 'vitest';
import { resolveLinkStatus } from '../seed/linkCheckStatus.js';
import { readLinkManualOverrides, type LinkManualOverride } from '../seed/linkManualOverrides.js';

describe('resolveLinkStatus (manual override precedence)', () => {
  it('treats a manually verified URL as linkOk, even with no automated check on record', () => {
    const manual: LinkManualOverride = { verifiedBy: 'manual', verifiedAt: '2026-11-10T00:00:00.000Z', note: 'Opened in a browser, confirmed by hand' };
    const resolved = resolveLinkStatus(undefined, manual);
    expect(resolved.linkOk).toBe(true);
    expect(resolved.linkVerifiedManually).toBe(true);
    expect(resolved.linkManualVerifiedAt).toBe('2026-11-10T00:00:00.000Z');
    expect(resolved.linkManualNote).toBe('Opened in a browser, confirmed by hand');
  });

  it('a manual override always wins, even when the automated check failed — the automated check never overrides it', () => {
    const manual: LinkManualOverride = { verifiedBy: 'manual', verifiedAt: '2026-11-10T00:00:00.000Z' };
    const resolved = resolveLinkStatus({ ok: false, reason: 'timeout', detail: 'No response within 10s', checkedAt: '2026-11-11T00:00:00.000Z' }, manual);
    expect(resolved.linkOk).toBe(true);
    expect(resolved.linkVerifiedManually).toBe(true);
    // The failed automated result is not surfaced once a manual override exists.
    expect(resolved.linkFailureReason).toBeUndefined();
  });

  it('falls back to the automated check result when there is no manual override', () => {
    const resolvedOk = resolveLinkStatus({ ok: true, httpStatus: 200, detail: 'HTTP 200', checkedAt: '2026-11-10T00:00:00.000Z' }, undefined);
    expect(resolvedOk.linkOk).toBe(true);
    expect(resolvedOk.linkVerifiedManually).toBeUndefined();

    const resolvedFail = resolveLinkStatus({ ok: false, reason: 'blocked', detail: 'HTTP 401', checkedAt: '2026-11-10T00:00:00.000Z' }, undefined);
    expect(resolvedFail.linkOk).toBe(false);
    expect(resolvedFail.linkFailureReason).toBe('blocked');
  });

  it('is neither ok nor failed when a URL has never been checked at all and has no override', () => {
    const resolved = resolveLinkStatus(undefined, undefined);
    expect(resolved.linkOk).toBeUndefined();
    expect(resolved.linkVerifiedManually).toBeUndefined();
  });

  it('readLinkManualOverrides() never throws when the file is absent or empty (the file is optional)', () => {
    expect(() => readLinkManualOverrides()).not.toThrow();
    expect(readLinkManualOverrides()).toEqual(expect.any(Object));
  });
});
