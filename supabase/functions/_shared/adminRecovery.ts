// "requested" records that Auth accepted the request. Only the provider
// and recipient mail server can confirm its later delivery.
export async function requestAdminRecovery(
  email: string,
  site: string | undefined,
  send: (email: string, options: { redirectTo: string }) => Promise<{ error: unknown }>,
): Promise<'requested' | 'unconfirmed'> {
  try {
    const url = new URL(site || 'https://fagerborgbk.no')
    if (url.username || url.password || !['https://fagerborgbk.no', 'https://www.fagerborgbk.no'].includes(url.origin)) {
      return 'unconfirmed'
    }
    const result = await send(email, {redirectTo: url.origin + '/auth?type=recovery'})
    return result?.error === null ? 'requested' : 'unconfirmed'
  } catch {
    // Never log the provider body or retry a request with an uncertain outcome.
    return 'unconfirmed'
  }
}
