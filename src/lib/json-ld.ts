const JSON_LD_ESCAPE_PATTERN = /[<>&\u2028\u2029]/g;

const JSON_LD_ESCAPE_MAP: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

/**
 * Serializes a JSON-LD object into an HTML-safe JSON string suitable for
 * embedding inside `<script type="application/ld+json">`.
 *
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 as JSON Unicode escape sequences
 * so untrusted or plain-text metadata cannot close the `<script>` tag or inject
 * raw HTML, while remaining valid JSON for parsers and search engines.
 */
export function serializeJsonLd(block: Record<string, unknown>): string {
  return JSON.stringify(block).replace(
    JSON_LD_ESCAPE_PATTERN,
    (char) => JSON_LD_ESCAPE_MAP[char] ?? char,
  );
}
