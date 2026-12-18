const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

/** Count English sentence segments containing a letter or number, including an unfinished final sentence. */
export function countSentences(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;

  let count = 0;
  let previous = "";
  for (const { segment } of segmenter.segment(trimmed)) {
    if (!/[\p{L}\p{N}]/u.test(segment)) continue;
    // ICU can split titles and initialisms before a capitalized name, e.g. Dr. Lee or U.S. Navy.
    const title = /\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr)\.\s*$/i.test(previous);
    const initialism = /\b(?:[A-Z]\.){2,}\s*$/.test(previous);
    const startsSentence = /^(?:I|It|He|She|We|They|The|This|That|These|Those|Both|However|Then|Response)\b/.test(segment);
    if (!title && !(initialism && !startsSentence)) count++;
    previous = segment;
  }
  return count;
}

/** Apply inclusive bounds independently. Legacy scenarios with no targets accept any count. */
export function validateSentenceRange(text: string, min?: number | null, max?: number | null) {
  const count = countSentences(text);
  const status = min != null && count < min ? "too-short" : max != null && count > max ? "too-long" : "ok";
  return { count, min, max, valid: status === "ok", status } as const;
}
