// Both hooks send one message per request. The previous backend could return
// success:true even when it failed for every recipient, so verify the receipt.
export function membershipAccepted(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const reply = data as Record<string, unknown>;
  if (reply.success !== true || reply.sent !== 1 || reply.failed !== 0 ||
      !Array.isArray(reply.results) || reply.results.length !== 1) return false;
  const [receipt] = reply.results;
  return receipt?.success === true && typeof receipt.id === 'string' && !!receipt.id.trim();
}

export function membershipFeedback(results: boolean[]) {
  const accepted = results.filter(Boolean).length;
  if (accepted > 0 && accepted === results.length) {
    return {
      title: 'Utsending godkjent av e-posttjenesten',
      description: `${accepted} av ${results.length} tatt imot for utsending.`,
    };
  }
  return {
    title: accepted ? 'Delvis bekreftet utsending' : 'Ingen utsending bekreftet',
    description: `${accepted} av ${results.length} bekreftet. Sjekk e-postloggen før du sender på nytt.`,
    variant: 'destructive' as const,
  };
}
