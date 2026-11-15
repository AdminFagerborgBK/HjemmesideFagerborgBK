import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { CLUB_BLUE_DEEP, CLUB_LOGO, SOCIAL_LINKS, wrapNewsletter } from './newsletterShell.ts';

const CONTENT = '<h2>Kampreferat</h2><p>Fagerborg vant 3-1 borte.</p>';

Deno.test('hero uses the club photo and the month', () => {
  const html = wrapNewsletter(CONTENT, 'november 2026', 'https://example.com/fotball.jpg', null);
  assertStringIncludes(html, "url('https://example.com/fotball.jpg')");
  assertStringIncludes(html, 'Nyhetsbrev · november 2026');
  assertStringIncludes(html, CLUB_LOGO);
});

Deno.test('hero falls back to the solid club-blue wall without a photo', () => {
  const html = wrapNewsletter(CONTENT, 'desember 2026', null, null);
  assertEquals(html.includes('background-image'), false);
  assertStringIncludes(html, `bgcolor="${CLUB_BLUE_DEEP}"`);
  assertStringIncludes(html, 'Fagerborg BK');
});

Deno.test('article text and a second club photo are kept', () => {
  const html = wrapNewsletter(CONTENT, 'oktober 2026', 'https://example.com/a.jpg', 'https://example.com/b.jpg');
  assertStringIncludes(html, '<p>Fagerborg vant 3-1 borte.</p>');
  assertStringIncludes(html, "url('https://example.com/b.jpg')");
});

Deno.test('footer carries social links, address and both preference links', () => {
  const html = wrapNewsletter(CONTENT, 'november 2026', null, null);
  for (const link of SOCIAL_LINKS) assertStringIncludes(html, link.url);
  assertStringIncludes(html, 'Fagerborggata 50 A');
  assertStringIncludes(html, '{{UNSUBSCRIBE_URL}}');
  assertStringIncludes(html, '{{PREFERENCES_URL}}');
});

Deno.test('month names with quotes cannot break the markup', () => {
  const html = wrapNewsletter(CONTENT, 'november "2026"', null, null);
  assertStringIncludes(html, 'november &quot;2026&quot;');
  assertEquals(html.includes('november "2026"'), false);
});
