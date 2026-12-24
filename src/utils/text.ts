/** Text functions without VS Code, so that they can be tested alone. */

export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function searchRegex(search: string, isRegex: boolean, caseSensitive: boolean): RegExp {
  return new RegExp(isRegex ? search : escapeRegex(search), caseSensitive ? 'g' : 'gi');
}

/** `$1` and `$&` in the replacement count only for a regex search. */
export function replaceText(text: string, regex: RegExp, replacement: string, isRegex: boolean): string {
  return isRegex ? text.replace(regex, replacement) : text.replace(regex, () => replacement);
}

/**
 * True when the text was read with the wrong encoding: it has replacement
 * characters that are not in the file. Saving it would destroy the originals.
 */
export function isMisread(text: string, bytes: Uint8Array): boolean {
  return text.includes('\uFFFD') && !Buffer.from(bytes).includes(Buffer.from('\uFFFD', 'utf8'));
}

/** Whether a file can have a match on one of its lines. Unsure counts as yes. */
export function mayMatch(bytes: Uint8Array, regex: RegExp): boolean {
  if (bytes.includes(0)) {
    // Binary, or UTF-16 with its mark
    return (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
  }
  const text = Buffer.from(bytes).toString('utf8');
  if (text.includes('\uFFFD')) return true;
  return text.split(/\r\n|\r|\n/).some((line) => {
    regex.lastIndex = 0;
    return regex.test(line);
  });
}
