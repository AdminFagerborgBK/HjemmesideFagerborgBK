import { describe, expect, it, vi } from 'vitest';
import { requestAdminRecovery } from '../../supabase/functions/_shared/adminRecovery';

describe('password invitation requests', () => {
  const address = 'test@example.invalid';
  it.each([undefined, 'https://fagerborgbk.no/', 'https://www.fagerborgbk.no'])('invokes the recovery mail method once on %s', async site => {
    const send = vi.fn().mockResolvedValue({error:null});
    expect(await requestAdminRecovery(address, site, send)).toBe('requested');
    expect(send).toHaveBeenCalledExactlyOnceWith(address,{ redirectTo: (site ?? 'https://fagerborgbk.no').replace(/\/$/, '') + '/auth?type=recovery' });
  });
  it.each(['https://fagerborgbk.no.example.invalid','https://a@www.fagerborgbk.no','http://fagerborgbk.no','invalid'])('refuses untrusted callback %s', async site => {
    const send = vi.fn();
    expect(await requestAdminRecovery(address, site, send)).toBe('unconfirmed');
    expect(send).not.toHaveBeenCalled();
  });
  it('does not disclose a failed request or replay an ambiguous result', async () => {
    for (const send of [vi.fn().mockRejectedValue(new Error('private')),vi.fn().mockResolvedValue({error:'private'}),vi.fn().mockResolvedValue({})]){
      expect(await requestAdminRecovery(address, undefined, send)).toBe('unconfirmed');
      expect(send).toHaveBeenCalledTimes(1);
    }
  });
});
