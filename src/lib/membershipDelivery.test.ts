import { describe, expect, it, vi } from 'vitest';
import { sendMembershipBatch } from '../../supabase/functions/_shared/membershipDelivery';
import { membershipAccepted, membershipFeedback } from './membershipDelivery';

const good = { data: { id: 'test-receipt' }, error: null };
const recipients = ['one@example.invalid', 'two@example.invalid'];

describe('membership and follow-up receipts', () => {
  it('requires provider acknowledgement and never reports inbox delivery', async () => {
    const one = await sendMembershipBatch([recipients[0]], async () => good);
    expect(membershipAccepted(one)).toBe(true);
    expect(membershipFeedback([true]).title).toMatch(/godkjent av e-posttjenesten/);
  });
  it('never treats old top-level success with zero accepted as sent', () => {
    expect(membershipAccepted({ success: true, sent: 0, failed: 1, results: [{success: false}] })).toBe(false);
    expect(membershipFeedback([false]).title).toBe('Ingen utsending bekreftet');
  });
  it('does not trust malformed, incomplete or contradictory receipts', () => {
    for (const input of [null, {}, {success:true}, {success:true, sent:1,failed:0,results:[{success:true,id:'  '}]},
      {success:true, sent:1,failed:0,results:[{success:false,id:'test-receipt'}]}]) {
      expect(membershipAccepted(input)).toBe(false);
    }
  });
  it('does not replay partial batches or echo provider errors', async () => {
    const send = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ error: 'sensitive-provider-detail' });
    const result = await sendMembershipBatch(recipients, send);
    expect(result).toMatchObject({ success: true, sent: 1, failed: 1 });
    expect(JSON.stringify(result)).not.toContain('sensitive-provider-detail');
    expect(send).toHaveBeenCalledTimes(2);
    expect(membershipFeedback([true,false]).title).toMatch(/Delvis/);
  });
  it('preserves ambiguity after timeout or absent acknowledgement without retrying', async () => {
    const send = vi.fn().mockRejectedValueOnce(Error('timeout')).mockResolvedValueOnce({data:null,error:null});
    const result = await sendMembershipBatch(recipients, send);
    expect(result).toMatchObject({ success: false, sent: 0, failed: 2 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(membershipFeedback([false,false]).description).toMatch(/Sjekk e-postloggen/);
  });
  it('zero accepted on provider rejection never sets success', async () => {
    const result = await sendMembershipBatch([recipients[0]], async () => ({ data:null, error:{ message:'invalid' } }));
    expect(result.success).toBe(false);
    expect(membershipAccepted(result)).toBe(false);
  });
});
