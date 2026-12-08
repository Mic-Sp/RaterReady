const minorWords = new Set("a an the and but or nor for so yet as at by in of on per to via with from into onto over than".split(" "));

/** Format stored instructional titles at render time so older content uses the same heading style. */
export function headingTitle(title: string): string {
  const words = /[\p{L}]+(?:[’'][\p{L}]+)*/gu;
  const lastWord = [...title.matchAll(words)].at(-1)?.index;
  return title.replace(words, (word: string, offset: number) => {
    if (word === "A" || /\p{Lu}/u.test(word.slice(1))) return word;
    const startsTitle = !/[\p{L}\p{N}]/u.test(title.slice(0, offset)) || /[:·—]\s*$/.test(title.slice(0, offset));
    if (!startsTitle && offset !== lastWord && minorWords.has(word.toLowerCase()) && title[offset - 1] !== "-") {
      return word.toLowerCase();
    }
    return word[0].toUpperCase() + word.slice(1);
  });
}
