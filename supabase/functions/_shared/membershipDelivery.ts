type ProviderResponse = { data?: { id?: string } | null; error?: unknown };

// One call per recipient. A timeout or missing receipt must never start a retry.
export async function sendMembershipBatch(
  recipients: string[],
  send: (email: string) => Promise<ProviderResponse>,
) {
  const results = [];
  for (const email of recipients) {
    try {
      const { data, error } = await send(email);
      if (!error && typeof data?.id === 'string' && data.id.trim()) {
        results.push({ email, success: true, id: data.id });
        continue;
      }
    } catch {
      // The provider may have accepted the message despite a lost response.
    }
    results.push({ email, success: false, error: 'Utsending ikke bekreftet' });
  }
  const sent = results.filter(r => r.success).length;
  return { success: sent > 0, sent, failed: results.length - sent, results };
}
