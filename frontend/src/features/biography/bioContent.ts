import DOMPurify from 'dompurify';

const LOOKS_LIKE_HTML = /<\/?[a-z][\s\S]*>/i;

const PURIFY = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'h2', 'h3', 'ul', 'ol', 'li'],
  ALLOWED_ATTR: [] as string[],
};

/** Escape plain text for safe HTML insertion. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Convert legacy `**bold**` markers inside an already-escaped string. */
function applyLegacyBold(escaped: string): string {
  return escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

/**
 * Plain biography text (blank-line paragraphs, optional `**bold**`) → HTML.
 */
export function plainToHtml(text: string): string {
  const chunks = text
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  if (chunks.length === 0) return '';

  return chunks
    .map((chunk) => {
      const withBreaks = escapeHtml(chunk).replace(/\n/g, '<br>');
      return `<p>${applyLegacyBold(withBreaks)}</p>`;
    })
    .join('');
}

export function sanitizeBioHtml(html: string): string {
  return DOMPurify.sanitize(html, PURIFY);
}

/** Normalize whatever is stored (plain or HTML) into sanitized HTML. */
export function normalizeBioHtml(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (LOOKS_LIKE_HTML.test(trimmed)) return sanitizeBioHtml(trimmed);
  return sanitizeBioHtml(plainToHtml(trimmed));
}

/**
 * Split biography HTML into top-level blocks for the quincunx layout.
 * Falls back to a single paragraph if parsing yields nothing.
 */
export function splitBioBlocks(html: string): string[] {
  const clean = sanitizeBioHtml(html);
  if (!clean.trim()) return [];

  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const blocks = Array.from(doc.body.children)
    .map((el) => el.outerHTML)
    .filter((block) => block.replace(/<[^>]+>/g, '').trim().length > 0);

  if (blocks.length > 0) return blocks;
  return [`<p>${clean}</p>`];
}
