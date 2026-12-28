import { render, screen, act, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Auth from './Auth';

const { getSession, onAuthStateChange } = vi.hoisted(() => ({
  getSession: vi.fn(), onAuthStateChange: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({supabase:{auth:{getSession, onAuthStateChange}}}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({toast:vi.fn()}) }));
vi.mock('@/components/ui/checkbox', () => ({ Checkbox: () => null }));
const session = { data: {session:{}} };
function mount(route: string) {
  onAuthStateChange.mockReturnValue({data:{subscription:{unsubscribe:vi.fn()}}});
  render(<MemoryRouter initialEntries={[route]}><Routes>
    <Route path="/auth" element={<Auth />} />
    <Route path="/admin" element={<div>Adminområde</div>} />
  </Routes></MemoryRouter>);
}
describe('password recovery', () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });
  it('keeps the password form on a recovery link with a session', async () => {
    getSession.mockResolvedValue(session);
    mount('/auth?type=recovery');
    await act(async () => onAuthStateChange.mock.calls[0][0]('INITIAL_SESSION',{}));
    expect(screen.getByText('Oppdater passord')).toBeInTheDocument();
    expect(screen.queryByText('Adminområde')).not.toBeInTheDocument();
  });
  it('keeps the password form on recovery even with a late previous session result', async () => {
    let resolve: (s: typeof session) => void;
    getSession.mockReturnValue(new Promise(r=>{resolve=r;}));
    mount('/auth');
    await act(async () => {
      onAuthStateChange.mock.calls[0][0]('PASSWORD_RECOVERY',{});
      resolve(session);
    });
    expect(screen.getByText('Oppdater passord')).toBeInTheDocument();
  });
  it('retains the usual redirect on normal login', async () => {
    getSession.mockResolvedValue(session);
    mount('/auth');
    await waitFor(() => expect(screen.getByText('Adminområde')).toBeInTheDocument());
  });
});
