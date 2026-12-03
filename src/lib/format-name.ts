const ROMAN_SUFFIX_RE = /^(?:ii|iii|iv|vi|vii|viii)$/i;

function capitalizeWord(word: string): string {
  if (!word) return word;
  if (ROMAN_SUFFIX_RE.test(word)) return word.toUpperCase();
  return word
    .split(/([-'])/)
    .map((part) => {
      if (part === '-' || part === "'" || !part) return part;
      const rest = part.length > 1 && part === part.toUpperCase() ? part.slice(1).toLowerCase() : part.slice(1);
      return part.charAt(0).toUpperCase() + rest;
    })
    .join('');
}

/**
 * Title-cases completed words immediately once followed by whitespace (`omire ` -> `Omire `)
 * while leaving the active trailing word untouched until a space is pressed or blur (`finalize`).
 */
export function formatNameLive(value: string, finalize = false): string {
  if (!value) return value;
  const parts = value.split(/(\s+)/);
  const lastIndex = parts.length - 1;

  const formatted = parts
    .map((part, idx) => {
      if (/^\s+$/.test(part)) return part;
      const isTrailingWord = idx === lastIndex && !finalize;
      if (isTrailingWord) return part;
      return capitalizeWord(part);
    })
    .join('');

  return finalize ? formatted.trim().replace(/\s+/g, ' ') : formatted;
}
