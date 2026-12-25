import { describe, expect, test } from 'bun:test';
import { serializeJsonLd } from '@/lib/json-ld';

describe('serializeJsonLd', () => {
  test('escapes <, >, &, U+2028, and U+2029 while preserving JSON.parse round-trip', () => {
    const payload = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'A < B & C > D',
      description: 'Line\u2028sep and Para\u2029sep',
    };

    const serialized = serializeJsonLd(payload);

    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');
    expect(serialized).not.toContain('\u2028');
    expect(serialized).not.toContain('\u2029');
    expect(serialized).toContain('\\u003c');
    expect(serialized).toContain('\\u003e');
    expect(serialized).toContain('\\u0026');
    expect(serialized).toContain('\\u2028');
    expect(serialized).toContain('\\u2029');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  test('prevents script tag breakout with lowercase, mixed-case, and HTML comment payloads', () => {
    const payload = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      description: 'Canary </script><meta name=canary content=jsonld-breakout>',
      mixedCase: 'Breakout </ScRiPt><img src=x onerror=alert(1)>',
      comment: '<!-- comment -->',
      nested: {
        items: [{ name: '</SCRIPT> & <!--' }],
      },
      '</script>': 'key breakout',
    };

    const serialized = serializeJsonLd(payload);

    expect(serialized.toLowerCase()).not.toContain('</script>');
    expect(serialized).not.toContain('<!--');
    expect(serialized).not.toContain('-->');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('\\u003c/ScRiPt\\u003e');
    expect(serialized).toContain('\\u003c!--');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  test('serializes normal JSON-LD objects unchanged when no special characters exist', () => {
    const payload = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' },
      ],
    };

    expect(serializeJsonLd(payload)).toBe(JSON.stringify(payload));
  });
});
