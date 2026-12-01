export const syntheticMarker = "DEMO - SYNTHETIC";

/** Return the display body of a leading disclosure, or null when the text has no leading marker. */
export function syntheticBody(text: string): string | null {
  const prefix = text.match(/^\s*DEMO - SYNTHETIC(?=$|[\s:]|[./·-](?=\s|$))(?:[ \t]*(?::|[./·-](?=\s|$)))?\s*/);
  return prefix ? text.slice(prefix[0].length) : null;
}
