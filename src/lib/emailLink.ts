type MailRequest = (request: {
  email: string;
  options: { shouldCreateUser: false; emailRedirectTo: string };
}) => Promise<{ error: { status?: number; code?: string; message?: string } | null }>;

export async function requestEmailLink(address: string, send: MailRequest) {
  const email = address.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return 'invalid';
  try {
    const { error } = await send({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: 'https://www.fagerborgbk.no/auth' },
    });
    if (error === null) return 'check';
    if (error?.status === 429 || error?.code === 'over_email_send_rate_limit' ||
        error?.code === 'over_request_rate_limit') return 'wait';
    // With account creation disabled, Auth may reject an unknown address as
    // an OTP signup. Do not expose account existence or raw provider errors.
    if (error?.code === 'user_not_found' || error?.code === 'user_banned' ||
        (error?.code === 'otp_disabled' && error.message?.trim().toLowerCase() === 'signups not allowed for otp')) {
      return 'check';
    }
    // A 400/422 alone does not prove a request was accepted.
    return 'unconfirmed';
  } catch {
    return 'unconfirmed';
  }
}
