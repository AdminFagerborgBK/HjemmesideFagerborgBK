/** A successful submission is not proof of final delivery.
 * Distinguish explicit refusal from unknown outcomes; never retry ambiguous sends. */
export type MailReceipt =
  | { state: 'accepted'; id: string }
  | { state: 'refused' | 'unknown'; id: null };

export async function mailReceipt(response: Pick<Response, 'ok' | 'status' | 'json'>): Promise<MailReceipt> {
  if (!response.ok) {
    return { state: response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 409 ? 'refused' : 'unknown', id: null };
  }
  try {
    const result = await response.json();
    if (!result?.error && typeof result?.id === 'string' && result.id.trim()) {
      return {state:'accepted', id:result.id.trim()};
    }
  } catch {
    // Lost or non-JSON acknowledgement. Leave uncertain for manual reconciliation.
  }
  return {state:'unknown', id:null};
}

export async function requireMailReceipt(response: Pick<Response, 'ok' | 'status' | 'json'>) {
  const receipt = await mailReceipt(response);
  if (receipt.state !== 'accepted') throw new Error('Utsendingen er ikke bekreftet.');
  return receipt.id;
}
