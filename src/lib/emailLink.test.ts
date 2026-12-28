import { assert, test } from 'vitest';
import { requestEmailLink } from './emailLink';

test('normalizes address and only requests links to fixed URL for existing accounts', async () => {
  const result = await requestEmailLink(' Test@example.invalid ', async request => {
    assert.deepEqual(request, { email:'test@example.invalid', options:{shouldCreateUser:false, emailRedirectTo:'https://www.fagerborgbk.no/auth'} });
    return {error:null};
  });
  assert.equal(result,'check');
});
test('keeps the same advice for an accepted request or an account-specific rejection', async () => {
  for (const error of [
    null,
    { status: 404, code: 'user_not_found' },
    { status: 403, code: 'user_banned' },
    { status: 422, code: 'otp_disabled', message: 'Signups not allowed for otp' },
  ]) {
    assert.equal(await requestEmailLink('test@example.invalid', async () => ({ error })), 'check');
  }
});
test('never treats missing configuration, CAPTCHA or ambiguous 4xx errors as success', async () => {
  for (const error of [
    { status: 400 }, { status: 422 }, { status: 400, code: 'email_provider_disabled' },
    { status: 422, code: 'otp_disabled' }, { status: 422, code: 'captcha_failed' },
    { status: 400, code: 'hook_timeout' }, { status: 400, code: 'provider_disabled' },
  ]) {
    assert.equal(await requestEmailLink('test@example.invalid', async () => ({ error })), 'unconfirmed');
  }
});
test('recognizes provider rate limits without a retry even when the HTTP status is absent', async () => {
  for (const code of ['over_request_rate_limit', 'over_email_send_rate_limit']) {
    let calls = 0;
    const result = await requestEmailLink('test@example.invalid', async () => {
      calls++;
      return { error: { code } };
    });
    assert.equal(result, 'wait');
    assert.equal(calls, 1);
  }
});
test('reports generic errors and rate limits without retry', async () => {
  let count = 0;
  for (const status of [429,500,503]) {
    const result = await requestEmailLink('test@example.invalid', async () => {count++;return {error:{status}};});
    assert.equal(result,status === 429 ? 'wait' : 'unconfirmed');
  }
  assert.equal(await requestEmailLink('test@example.invalid', async () => {count++;throw Error('private');}),'unconfirmed');
  assert.equal(count,4);
});
test('invalid email does not trigger a request', async () => {
  let count = 0;
  assert.equal(await requestEmailLink('bad', async () => {count++;return {error:null};}),'invalid');
  assert.equal(count,0);
});
