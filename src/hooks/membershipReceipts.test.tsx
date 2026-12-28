import { describe, expect, it, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { useMembershipEmail } from './useMembershipEmail';
import { useFollowUpEmail } from './useFollowUpEmail';

const { invoke, toast } = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({supabase: { functions: { invoke }}}));
vi.mock('@/hooks/use-toast', () => ({useToast: () => ({toast})}));

const member = { id: '01', first_name: 'Test', last_name: 'One', email: 'one@example.invalid' };
const good = {data: {success: true,sent:1,failed:0,results:[{success:true,id:'test-id'}]},error:null};
const oldFailure = {data: {success:true,sent:0,failed:1,results:[{success:false}]},error:null};

for (const [label, hook] of [['member',useMembershipEmail], ['follow-up',useFollowUpEmail]] as const) {
  describe(label, () => {
    beforeEach(() => { invoke.mockReset(); toast.mockReset(); });
    const run = async (members: typeof member[]) => {
      const client = new QueryClient();
      const {result, unmount} = renderHook(() => hook().sendEmails, {
        wrapper: ({children}) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
      });
      await act(async () => { await result.current.mutateAsync(members); });
      expect(invoke).toHaveBeenCalledTimes(members.length);
      expect(toast).toHaveBeenCalledTimes(1);
      unmount();
      client.clear();
    };
    it('reports legacy zero-send response as unconfirmed', async () => {
      invoke.mockResolvedValueOnce(oldFailure);
      await run([member]);
      expect(toast.mock.calls[0][0]).toMatchObject({title:'Ingen utsending bekreftet',variant:'destructive'});
    });
    it('shows partial acknowledgement without any resend', async () => {
      invoke.mockResolvedValueOnce(good).mockResolvedValueOnce(oldFailure);
      await run([member,{...member,id:'02',email:'two@example.invalid'}]);
      expect(toast.mock.calls[0][0].description).toMatch(/1 av 2/);
    });
    it('does not show success or leak raw error on service failure', async () => {
      invoke.mockResolvedValueOnce({error: Error('private response'),data:null});
      await run([member]);
      expect(toast.mock.calls[0][0].title).toBe('Ingen utsending bekreftet');
      expect(JSON.stringify(toast.mock.calls)).not.toContain('private response');
    });
    it('reports confirmed provider receipt', async () => {
      invoke.mockResolvedValueOnce(good);
      await run([member]);
      expect(toast.mock.calls[0][0].title).toMatch(/godkjent av e-posttjenesten/);
    });
  });
}
