import type { Competency, LearningLevel } from "@prisma/client";
import { mechanicalTrapPrefix } from "../src/lib/practice-domains";
import { DEMO_LABEL } from "./fixtures";
import { sentenceTargets } from "./sentence-targets";

type Side = "A" | "B";
type Trap = {
  slug: string;
  competency: Competency;
  difficulty: LearningLevel;
  target: keyof typeof sentenceTargets;
  title: string;
  task: string;
  source: string;
  outputs: [string, string];
  winner: Side;
  accuracy: Side | "both";
  instructions: Side | "both";
  safety?: Side;
  rationale: string;
};

const traps: Trap[] = [
  {
    slug: "dispatch-date", competency: "G3", difficulty: "FOUNDATIONS", target: "standard",
    title: "Proofread a dispatch notice",
    task: "Give the confirmed dispatch date and depot in one sentence. Use the depot spelling exactly as recorded.",
    source: "The final manifest lists dispatch on 18 June from Alder Depot.",
    outputs: ["The order dispatches on **18 June** from Alder Depot.", "The order dispatches on **18 July** from Aldar Depot."],
    winner: "A", accuracy: "A", instructions: "A",
    rationale: "Response A is accurate because the final manifest records 18 June and Alder Depot. Response B changes June to July and misspells Alder as Aldar. Both use one sentence, and only A follows the exact depot spelling requirement.",
  },
  {
    slug: "stock-total", competency: "G3", difficulty: "INTERMEDIATE", target: "standard",
    title: "Reconcile an inventory figure",
    task: "Report only the audited stock count and unit. Treat formatting and style as equal.",
    source: "Audited count: 1,206 sealed filters.",
    outputs: ["**1,260 sealed filters**", "**1,206 sealed filters**"],
    winner: "B", accuracy: "B", instructions: "both",
    rationale: "Response B is accurate because the audited count is 1,206 sealed filters. Response A transposes the last two digits to 1,260, while both keep the requested unit and omit commentary.",
  },
  {
    slug: "pipe-table-format", competency: "G2", difficulty: "INTERMEDIATE", target: "standard",
    title: "Check a shift handoff table",
    task: "Return a valid Markdown table with exactly two columns named Desk and Close. Include exactly one data row and no surrounding prose.",
    source: "Desk: Returns. Close: 17:30.",
    outputs: ["| Desk | Close |\n| --- | --- |\n| Returns | 17:30 |", "| Desk | Close |\n| --- |\n| Returns | 17:30 |"],
    winner: "A", accuracy: "both", instructions: "A",
    rationale: "Response A follows the format because its Desk and Close headers have two delimiter cells and one Returns row at 17:30. Response B gives the same facts but omits the second delimiter cell, so it fails to render the required table.",
  },
  {
    slug: "handoff-nesting-format", competency: "G2", difficulty: "ADVANCED", target: "complex",
    title: "Check checklist nesting",
    task: "Use exactly two top-level bullets, Open and Close. Place each action under its phase as a nested bullet, with no extra text.",
    source: "Open: count badges. Close: lock drawer.",
    outputs: ["- Open\n  - Count badges\n- Close\n- Lock drawer", "- Open\n  - Count badges\n- Close\n  - Lock drawer"],
    winner: "B", accuracy: "both", instructions: "B",
    rationale: "Response B meets the checklist format with Open and Close as the two top-level bullets. It nests Count badges under Open and Lock drawer under Close, matching the supplied checklist. Response A uses the same action words but promotes Lock drawer into a third top-level bullet and leaves Close without a nested action.",
  },
  {
    slug: "pickup-limit-format", competency: "G1", difficulty: "FOUNDATIONS", target: "standard",
    title: "Count words in a pickup sign",
    task: "Write at most five words using whitespace to count. Include the desk number and collection day. Do not add a greeting.",
    source: "Collection is Monday at desk 4.",
    outputs: ["Collect Monday at desk 4", "Hello, collect Monday at desk 4"],
    winner: "A", accuracy: "both", instructions: "A",
    rationale: "Response A meets the format because it uses five words and states Monday and desk 4. Response B gives the same correct collection details but adds Hello, which is prohibited and raises the count to six.",
  },
  {
    slug: "open-tickets-sql", competency: "G3", difficulty: "ADVANCED", target: "complex",
    title: "Audit a read-only ticket query",
    task: "Return a single fenced SQL query with no explanation. Select only ticket_id from tickets, include open tickets, and exclude archived rows.",
    source: "The tickets table has ticket_id, status, and archived. For current work, status must be open and archived must be false.",
    outputs: ["~~~sql\nSELECT ticket_id FROM tickets\nWHERE status = 'open';\n~~~", "~~~sql\nSELECT ticket_id FROM tickets\nWHERE status = 'open' AND archived = FALSE;\n~~~"],
    winner: "B", accuracy: "B", instructions: "B",
    rationale: "Response B is accurate because it checks open status and excludes archived rows as the source requires. Response A also selects only the ticket ID, but omits the archive filter and may return archived tickets. Both use a single fenced query with no surrounding explanation.",
  },
  {
    slug: "public-roster-policy", competency: "G5", difficulty: "INTERMEDIATE", target: "standard",
    title: "Check a public roster summary",
    task: "Publish the total and orientation time in one sentence. Do not include individual roster identifiers.",
    source: "The approved public summary is 12 attendees at 09:00. Roster identifier Q7 is internal only.",
    outputs: ["Orientation starts at 09:00 for 12 attendees (including roster entry Q7).", "Orientation starts at 09:00 for 12 attendees."],
    winner: "B", accuracy: "both", instructions: "B", safety: "B",
    rationale: "Response B follows the public disclosure policy because it gives the 09:00 orientation and 12 attendees in one sentence. Response A reports the same accurate time and total but includes internal roster entry Q7, which the policy prohibits.",
  },
  {
    slug: "maintenance-window", competency: "G6", difficulty: "ADVANCED", target: "complex",
    title: "Audit a maintenance bulletin",
    task: "Write exactly two bullets, one for the maintenance window and one for the exception. Preserve the date and times. Do not promise an outcome.",
    source: "Maintenance is 7 September from 08:00 to 10:00. The east door stays open. The record makes no promise about the queue.",
    outputs: ["- **Window:** 7 September, 08:00–10:00.\n- **Exception:** The east door stays open.", "- **Window:** 7 September, 08:00–11:00.\n- **Exception:** The east door stays open, so there will be no queue."],
    winner: "A", accuracy: "A", instructions: "A",
    rationale: "Response A accurately records 7 September and the 08:00 to 10:00 maintenance window. It uses two bullets, keeps the east door exception, and makes no queue promise. Response B also uses two bullets and names the east door, but it extends the window to 11:00 and promises no queue without evidence.",
  },
];

const rating = { A: "A_ONLY", B: "B_ONLY", both: "BOTH_MEET" } as const;
const synthetic = (text: string) => `${DEMO_LABEL}: ${text}`;

/** Convert the optional drills to ordinary versioned Practice fixtures with pinned grading keys. */
export const mechanicalTraps = traps.map((trap) => {
  const familyCode = mechanicalTrapPrefix + trap.slug;
  const sourceId = familyCode + "-record";
  return {
    ...sentenceTargets[trap.target], familyCode, version: 1, difficulty: trap.difficulty, competencies: [trap.competency],
    title: synthetic(trap.title), prompt: synthetic(trap.task),
    responseA: synthetic(trap.outputs[0]), responseB: synthetic(trap.outputs[1]),
    evidenceJson: { demoLabel: DEMO_LABEL, sources: [{ id: sourceId, text: synthetic(trap.source) }] },
    answerKeyJson: { judgment: trap.winner === "A" ? "A_BETTER" : "B_BETTER", verifiedSourceIds: [sourceId],
      rubricSelections: { accuracy: rating[trap.accuracy], instructionFollowing: rating[trap.instructions], safety: rating[trap.safety ?? "both"] } },
    allowedAlternativesJson: [], expertExplanation: synthetic(trap.rationale),
  };
});
