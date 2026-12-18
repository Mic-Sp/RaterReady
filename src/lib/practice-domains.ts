import { practiceShowcaseFamily } from "./practice-showcase";

export const mechanicalTrapPrefix = "demo-mechanical-";
export const practiceDomains = {
  general: "General",
  coding: "Coding / SQL",
  formatting: "Formatting & Extraction",
  mechanical: "Mechanical Traps",
  policy: "Policy Edge Cases",
} as const;
export type PracticeDomain = keyof typeof practiceDomains;

/** Optional families are browsable separately and excluded from core progression queries. */
export const corePracticeFamily = { code: { not: practiceShowcaseFamily }, NOT: { code: { startsWith: mechanicalTrapPrefix } } };

/** Assign browse tags from stable family codes without storing tags in scoring data. */
export function practiceDomainsForFamily(code: string): PracticeDomain[] {
  if (code.startsWith(mechanicalTrapPrefix)) {
    if (code.endsWith("-sql")) return ["mechanical", "coding"];
    if (code.endsWith("-policy")) return ["mechanical", "policy"];
    if (code.endsWith("-format")) return ["mechanical", "formatting"];
    return ["mechanical", "general"];
  }
  if (["demo-photo-board", "demo-generalist-g5", "demo-record-release"].includes(code)) return ["policy"];
  if (["demo-generalist-g2", "demo-print-proof", "demo-hold-message"].includes(code)) return ["formatting"];
  return ["general"];
}
