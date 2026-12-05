/**
 * Paste-ready Web Store fields from store/LISTING.md.
 *
 * Every dashboard field lives in LISTING.md as the first code block under a
 * `### <heading>`. The file wraps text at about 80 columns for reading, but the
 * dashboard keeps every newline, so `unwrapForStore` rejoins wrapped lines
 * while keeping paragraph breaks, bullets and ALL-CAPS section headings.
 */

const BULLET = '•';
const HEADING_PATTERN = /^[A-Z0-9][A-Z0-9 '’&-]+$/;

/**
 * @param {string} markdown
 * @param {string} heading Text after `### `, exactly as written.
 * @returns {string} The block's content, without the fences.
 */
export function listingBlock(markdown, heading) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line === `### ${heading}`);
  if (start === -1) throw new Error(`listingBlock: heading "${heading}" not found`);
  const open = lines.findIndex((line, i) => i > start && (line.startsWith('```') || line.startsWith('#')));
  if (open === -1 || !lines[open].startsWith('```')) {
    throw new Error(`listingBlock: no code block under "${heading}"`);
  }
  const close = lines.findIndex((line, i) => i > open && line.startsWith('```'));
  if (close === -1) throw new Error(`listingBlock: unclosed code block under "${heading}"`);
  return lines.slice(open + 1, close).join('\n');
}

/** @param {string} line */
const isHeading = (line) => line.length > 3 && HEADING_PATTERN.test(line);

/**
 * @param {string} text Hard-wrapped text.
 * @returns {string} The same text with each paragraph and bullet on one line.
 */
export function unwrapForStore(text) {
  const out = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const previous = out.at(-1);
    const continues =
      line !== '' && previous !== undefined && previous !== '' &&
      !line.startsWith(BULLET) && !isHeading(line) && !isHeading(previous);
    if (continues) out[out.length - 1] = `${previous} ${line}`;
    else out.push(line);
  }
  return out.join('\n');
}
