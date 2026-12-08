// Matching a search text against the words a page shows (event titles,
// category names), which are translated in the browser and so cannot be
// searched by the backend. Shared by the audit trail and the dataspace activity.

// Shorter text would name almost every label ("a" is in most of them). Same
// floor as the backend's organization search (MIN_ORGANIZATION_TEXT_LENGTH).
export const MIN_NAMING_TEXT_LENGTH = 3;

// Lower case, without accents, so "evenement" finds "Événement".
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// The search's words, folded; none when the text is too short to name a label.
export function namingWords(search: string): string[] {
  const text = foldText(search.trim());
  return text.length < MIN_NAMING_TEXT_LENGTH ? [] : text.split(/\s+/);
}

// True when every word of the text is somewhere in the label, so "data
// product" and "product data" both find "Data Product Published".
export function labelHasWords(label: unknown, words: string[]): boolean {
  if (typeof label !== 'string' || words.length === 0) return false;
  const folded = foldText(label);
  return words.every((word) => folded.includes(word));
}
