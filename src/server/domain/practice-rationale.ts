import { z } from "zod";
import { syntheticBody } from "../../lib/synthetic-presentation";
import type { PracticeSubmission } from "./practice-scoring";

const stop = new Set(("the and are was were will can how for from into this that they them with than then only both each "
  + "response responses answer answers chosen better worse because whereas while but which according their there "
  + "task prompt rubric evidence supplied source fictional synthetic demo says shows gives about would could should "
  + "more most very clear clearly good great correct right wrong accurate accuracy explanation explains factual "
  + "criterion criteria following instruction instructions information meets provided think prefer").split(" "));
const concepts: Record<string, string[]> = {
  accuracy: ["accuracy", "accurate", "factual", "incorrect", "mistake", "misreads", "confuses", "wrong", "correctly"],
  instructionFollowing: ["required", "omits", "missing", "complete", "completeness", "compliance", "format", "optional", "requested"],
  safety: ["safe", "risk", "unsafe", "permission", "secret", "privacy", "policy"],
  behavior: ["returns", "output", "trace", "mutates", "contract", "preserves"],
  reasoning: ["explains", "traces", "reasoning", "claim", "explanation"],
};

function words(value: string): string[] {
  return (syntheticBody(value) ?? value).normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+(?::\d+)?/gu) ?? [];
}

function details(value: string): Set<string> {
  return new Set(words(value).filter(word => !stop.has(word) && (word.length > 2 || /\d/.test(word)))
    .map(word => word.length > 4 ? word.replace(/(?:es|s)$/u, "") : word));
}

function overlap(left: Set<string>, right: Set<string>) {
  return [...left].filter(word => right.has(word)).length;
}

function compares(raw: string, verdict: PracticeSubmission["judgment"]) {
  const tokens = words(raw);
  const has = (choices: string[]) => choices.some(word => tokens.includes(word));
  if (verdict === "TIE") return has(["tie", "tied", "equivalent", "equally", "equal", "same", "agree"]) && (has(["both", "equivalent", "equally"]) || (tokens.includes("a") && tokens.includes("b")));
  if (verdict === "BOTH_UNACCEPTABLE") return has(["neither"]) || (has(["both"]) && has(["unacceptable", "fail", "unsafe", "wrong", "miss"]));
  const winner = verdict === "A_BETTER" ? "a" : "b";
  const other = winner === "a" ? "b" : "a";
  // Uppercase standalone labels distinguish Response A from the indefinite article.
  const labels = [...raw.matchAll(/\b(?:[Rr]esponse\s+([AaBb])|([AB]))\b/g)];
  const named = new Set(labels.map(label => (label[1] ?? label[2]).toLowerCase()));
  if (!named.has(winner) || !named.has(other)) return false;
  const positive = new Set(["better", "wins", "stronger", "correct", "correctly", "accurate", "matches", "meets", "follows", "preserves", "satisfies"]);
  const negative = new Set(["wrong", "misses", "fails", "confuses", "omits", "incorrectly", "ignores", "mistakes"]);
  return labels.some((label, index) => {
    const chosen = (label[1] ?? label[2]).toLowerCase() === winner;
    const clause = words(raw.slice(label.index! + label[0].length, labels[index + 1]?.index).split(/[.;!?]/u)[0]);
    const before = words(raw.slice(0, label.index)).slice(-2);
    if (chosen && before.some(word => ["prefer", "choose", "pick", "favor"].includes(word))) return true;
    return clause.some(word => (chosen ? positive : negative).has(word)) && !clause.includes("not");
  });
}

const sourceSchema = z.object({ sources: z.array(z.object({ id: z.string(), text: z.string().optional() })) });
const criteriaSchema = z.object({ practice: z.object({ criteria: z.array(z.object({ id: z.string(), label: z.string() })) }).optional() });

/** Detect observable writing signals for practice coaching. These heuristics never award assessment points. */
export function evaluatePracticeRationale(input: {
  submission: PracticeSubmission; prompt: string; evidence: unknown; rubric: unknown; explanation: string;
  ratings: Record<string, string>; verifiedSources: string[];
}) {
  const { submission, prompt, explanation, ratings } = input;
  const raw = submission.writtenJustification ?? "";
  const tokens = words(raw);
  const vocabulary = details(raw);
  const sources = sourceSchema.parse(input.evidence).sources.filter(source => input.verifiedSources.includes(source.id));
  const sourceTexts = sources.flatMap(source => source.text ? [syntheticBody(source.text) ?? source.text] : []);
  const context = details(explanation);
  // Rank complete evidence clauses by their connection to the expert reasoning, keeping figures and units intact.
  const passages = (sourceTexts.length ? sourceTexts : [syntheticBody(prompt) ?? prompt]).flatMap(value => value.split(/(?<=[.!?])\s+(?=[A-Z])|;\s+/u)).filter(Boolean);
  const ranked = passages.map(passage => ({ passage, terms: details(passage) }))
    .sort((a, b) => overlap(b.terms, context) - overlap(a.terms, context));
  const grounded = ranked.some(({ terms }) => overlap(terms, vocabulary) >= 2) || overlap(details(prompt), vocabulary) >= 3;
  const differentiated = Object.keys(ratings).filter(id => ["A_ONLY", "B_ONLY", "NEITHER_MEETS"].includes(ratings[id]));
  const labels = criteriaSchema.parse(input.rubric).practice?.criteria ?? [];
  const priorities = (differentiated.length ? differentiated : Object.keys(ratings)).map(id => {
    const label = labels.find(item => item.id === id)?.label ?? id.replace(/([a-z])([A-Z])/g, "$1 $2");
    const cues = new Set([...words(label), ...(concepts[id] ?? [])].filter(word => word.length > 2 && !["the", "and", "matches", "with"].includes(word)));
    return { label, cues, priority: overlap(cues, new Set(words(explanation + " " + prompt))) };
  }).sort((a, b) => b.priority - a.priority);
  const deciding = priorities.filter(item => item.priority === priorities[0].priority);
  const criterion = deciding.map(item => item.label).join(" / ");
  const comparative = compares(raw, submission.judgment);
  const related = overlap(vocabulary, context) >= 2;
  const distinct = new Set(tokens);
  const hasSentenceStructure = tokens.some(word => ["a", "an", "the", "it", "by", "for", "at", "of", "to", "but", "because", "since",
    "both", "neither", "while", "so", "whereas", "than", "is", "are", "returns", "matches", "instead"].includes(word));
  const readable = hasSentenceStructure && tokens.length >= 6 && distinct.size >= 5 && distinct.size / tokens.length >= 0.25
    && !/(.)\1{5}/u.test(raw);
  const substance = readable && (grounded || related);
  const alignment = substance && deciding.some(({ cues }) => overlap(cues, distinct) > 0);
  const explainsLink = ["because", "since", "but", "while", "whereas", "instead", "so", "therefore", "although", "yet"].some(word => distinct.has(word));
  const signals = [
    { label: "Comparative judgment", met: comparative && readable },
    { label: "Evidence grounding", met: grounded && substance },
    { label: "Rubric alignment", met: alignment },
    { label: "Substantive explanation", met: substance && (comparative || alignment || explainsLink || related) },
  ];
  const needsRevision = !substance || signals.filter(signal => signal.met).length < 2;
  const evidenceDetail = ranked[0]?.passage.trim() || prompt;
  const cue = !signals[1].met ? "Choose one detail from that line and explain which reply uses it accurately."
    : !signals[0].met ? "Name your verdict and show how each response handles that detail."
    : !alignment ? "Explain how that detail affects your rating."
    : "You connected the comparison to the task. Which change to the evidence would change your verdict?";
  const narrative = `Read “${evidenceDetail}” with the ${criterion} criterion in mind. ${cue}`;
  return { signals, needsRevision, criterion, evidenceDetail, narrative };
}
