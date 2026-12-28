import { describe, expect, it, vi } from 'vitest';
import { mailReceipt, requireMailReceipt } from '../../supabase/functions/_shared/mailReceipt';

const mock = (status: number, result: unknown) => ({
  status, ok: status >= 200 && status < 300, json: vi.fn().mockResolvedValue(result),
});

describe('transactional mail acknowledgement', () => {
  it('accepts a nonempty submission receipt', async () => {
    expect(await requireMailReceipt(mock(201, { id:'fixture-id' }))).toBe('fixture-id');
  });
  it.each([401, 403, 422, 429])('rejects HTTP %d without exposing provider data', async status => {
    const response = mock(status,{ id:'unrelated', error:'private' });
    expect(await mailReceipt(response)).toEqual({state:'refused',id:null});
    await expect(requireMailReceipt(response)).rejects.toThrow('Utsendingen er ikke bekreftet.');
    expect(response.json).not.toHaveBeenCalled();
  });
  it.each([408,409,500,504])('preserves ambiguous HTTP %d for reconciliation', async status => {
    expect(await mailReceipt(mock(status,{}))).toEqual({state:'unknown',id:null});
  });
  it('does not turn empty, invalid or contradictory receipts into successful submissions', async () => {
    for (const payload of [undefined,{}, {id:' '},{id:42},{error:'private', id:'x'}]){
      expect(await mailReceipt(mock(200,payload))).toEqual({state:'unknown',id:null});
    }
    const bad = mock(200,{}); bad.json.mockRejectedValue(Error('private'));
    expect(await mailReceipt(bad)).toEqual({state:'unknown',id:null});
    expect(bad.json).toHaveBeenCalledTimes(1);
  });
});
