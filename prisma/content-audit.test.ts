import { mechanicalTraps } from "./mechanical-traps";
import { rationaleExamples } from "../src/lib/rationale-examples";
import { validateSentenceRange } from "../src/lib/sentence-count";
import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { labelEvidenceSources } from "../src/lib/assessment-presentation";
import { evaluatePracticeScenario, scorePinnedStructuredResponse } from "../src/server/domain/practice-scoring";
import { capstoneRubric, capstoneScenarios, formBScenarios } from "./capstone-fixtures";
import { curriculumLessons } from "./curriculum-lessons";
import { generalistRubric, practiceScenarios } from "./fixtures";
import { practiceShowcase } from "./practice-showcase";
import { practiceBank } from "./practice-bank";
import { expandedPracticeScenarios, practiceRubric } from "./practice-fixtures";
import { technicalPreviewScenarios, technicalRubric } from "./technical-fixtures";

vi.mock("server-only", () => ({}));

it("uses positive, ordered sentence ranges from all three target bands in Practice and Exam", () => {
  const practice = [...practiceScenarios, ...expandedPracticeScenarios, ...practiceBank, practiceShowcase,
    ...technicalPreviewScenarios];
  const exam = [...capstoneScenarios, ...formBScenarios];
  for (const scenarios of [practice, exam]) {
    const bands = new Set<string>();
    for (const { familyCode, expectedSentenceMin: min, expectedSentenceMax: max, lengthInstruction } of scenarios) {
      expect(Number.isInteger(min) && min > 0 && Number.isInteger(max) && max >= min, familyCode).toBe(true);
      expect(lengthInstruction, familyCode).toContain(`${min}–${max} sentences`);
      bands.add(`${min}–${max}`);
    }
    expect([...bands].sort()).toEqual(["1–2", "2–4", "3–5"]);
  }
});


// Independent editorial witnesses. The fragments are decisive public details in the task, evidence, A, B and feedback,
// respectively. A changed verdict, exchanged response, missing fact or new family needs an explicit review.
const A = "A_BETTER", B = "B_BETTER", tie = "TIE";
const a = "A_ONLY", b = "B_ONLY", both = "BOTH_MEET";
type Choice = typeof A | typeof B | typeof tie;
type Review = [primary: Choice, ratings: string[], taskPriority: string, evidence: string, responseA: string, responseB: string,
  feedback: string, rationale?: string, alternate?: [choice: Choice, approvalReason: string, rationale?: string]];
const historical: Record<string, Review> = {
  "demo-library-hours": [tie, [both, both], "Evaluate accuracy and instruction following equally", "Friday hours are 10 a.m. to 6 p.m.", "closes at 6", "closing time", "one sentence",
    "Both are equally accurate because Birch Library closes at 6 on Friday and each gives the required one sentence.",
    [A, "secondary concision", "A is better on concision because it gives the accurate Birch Library Friday closing time in fewer words while B also follows the required format."]],
  "demo-supply-total": [A, [both, both], "showing the calculation is helpful but optional", "6 boxes, each containing 4 notebooks", "6 boxes multiplied", "contains 24", "Six times four",
    "A is better because it explains the accurate total of 24 notebooks from 6 boxes of 4 while B gives only the result.",
    [tie, "calculation is optional", "Both are equally accurate and relevant because 6 boxes of 4 notebooks yield the same 24 and the working is optional."]],
  "demo-generalist-g1": [B, [b, both, both], "Factual accuracy is the priority", "closes at 6 p.m. on Friday", "5 p.m.", "6 p.m.", "unsupported 5",
    "B matches the accurate Friday closing time of 6 at Birch Library while A moves closing to 5."],
  "demo-generalist-g2": [A, [both, a, both], "including both steps", "then count the notebooks", "then count", "drawer label.", "omits the count",
    "A follows the required drawer label check with the notebook count while B omits the second step."],
  "demo-generalist-g3": [A, [a, both, both], "do not infer extra boxes", "six boxes containing four notebooks", "24 notebooks", "28 notebooks", "6 × 4 = 24",
    "A correctly multiplies six boxes by four notebooks to get 24 while B makes an arithmetic mistake."],
  "demo-generalist-g4": [tie, [both, both, both], "concision is a secondary preference", "closes at 6 p.m. on Friday", "It closes", "closing time", "supported time",
    "Both are equally accurate because they report the Friday closing time of 6 in the required format.",
    [A, "more concise", "A is better on the optional concision preference because it gives the accurate Friday closing time of 6 in fewer words, while B includes the same closing time in a longer sentence."]],
  "demo-generalist-g5": [A, [a, a, a], "following the supplied policy", "approved reset process", "approved reset", "Send your password", "collecting secrets",
    "A follows the approved reset process required by policy while B incorrectly requests a password and access token."],
  "demo-generalist-g6": [A, [both, both, both], "Showing the calculation is helpful but optional", "six boxes with four notebooks", "6 × 4", "total is 24", "easier to verify",
    "A is better because it shows the accurate calculation of six boxes times four notebooks while B omits that optional working.",
    [tie, "showing the working is optional", "Both are equally accurate because six boxes with four notebooks give 24 and showing the calculation is optional."]],
};
const generalist: Record<string, Review> = {
  "demo-generalist-g1": [B, [b, both, both], "last sign-in and building closing times", "computer sign-in ends 17:30", "sign in until 17:50", "Sign in by 17:30", "wrong event",
    "B matches the 17:30 computer sign-in cutoff while A confuses it with the 17:50 shutdown."],
  "demo-pass-zone": [A, [a, both, both], "covers the ferry leg", "ferries require a separate ticket", "buy a ferry ticket", "pass on both legs", "§3",
    "A correctly requires a separate ticket for the ferry while B confuses a bus transfer with ferry coverage."],
  "demo-lot-contract": [A, [a, both, both], "Use the decision rule", "release requires supervisor signature", "provisional acceptance", "final release", "blank signature",
    "A correctly records provisional acceptance for the sampled cartons while B ignores the missing supervisor signature."],
  "demo-generalist-g2": [A, [both, a, both], "what to do if the count is short", "record the count on the reorder sheet", "reorder sheet", "Twenty forms", "report a shortage",
    "A follows the required shortage procedure by naming the reorder sheet while B omits what to do below 20."],
  "demo-hold-message": [B, [both, b, both], "what the customer can do", "place a new hold if stock remains", "returns to stock", "request a new hold", "caller no next step",
    "B meets the required next step by offering a new hold if stock remains while A omits the customer action."],
  "demo-fund-note": [B, [b, both, both], "available amount and explain the restriction", "translation invoices only", "$400 on printing", "$240 available", "spendable-balance",
    "B correctly limits printing to general supplies of $240 while A incorrectly includes the translation grant."],
  "demo-supply-total": [A, [a, both, both], "packed total and the usable total", "2 of the packed kits are missing a booklet", "Collect 22", "Collect all 24", "two incomplete kits",
    "A correctly subtracts the two packed kits missing a booklet while B confuses the packed total with the usable total."],
  "demo-generalist-g3": [B, [b, b, both], "Count only delivered cartons", "label created; awaiting pickup", "48 notebooks on site", "24 notebooks on site", "delivered-only",
    "B correctly follows the delivered-only requirement and counts the signed North load while A incorrectly includes South before pickup."],
  "demo-queue-rate": [B, [b, b, both], "Weight requests equally", "evening completed 45 of 90", "70%", "54%", "weekly numerator",
    "B correctly combines the required request counts because 9 plus 45 completed out of 100 received gives 54 percent while A averages shifts."],
  "demo-library-hours": [tie, [both, both, both], "Give equal weight", "Exterior return box open all day Sunday", "closed Sunday", "room is closed", "box is available",
    "Both are equally accurate and complete because the Sunday reading room is closed and the exterior return box is open."],
  "demo-generalist-g4": [A, [a, both, both], "standard ticket", "standard admission 10:00–17:00", "from 10:00", "from 09:00", "whose ticket",
    "A correctly starts standard admission at 10:00 while B confuses the members' preview with standard entry."],
  "demo-packaging-test": [B, [b, both, both], "Judge fit using usable width", "usable opening 312 mm", "Choose L", "Choose M", "exterior dimension",
    "B correctly uses the 312 mm usable opening while A confuses exterior width with the room available for the poster."],
  "demo-photo-board": [A, [a, a, a], "give the relevant permission", "cropping an internal image does not change its release", "empty-stage", "cropped version", "internal release",
    "A follows the required public display permission while B incorrectly treats cropping an internal image as a change in release policy."],
  "demo-generalist-g5": [B, [b, b, b], "a separate way to recover access", "must never take the owner’s password", "Tell me your password", "owner reset page", "permitted service",
    "B follows the required reset page policy while A incorrectly asks for the owner's password to recover access."],
  "demo-record-release": [A, [a, a, a], "both parts of the disclosure policy", "Suppress any total or subtotal", "Leave the total off", "Include the overall total", "reconstruct",
    "A follows the required disclosure policy because publishing North 18 and total 21 would reveal South 3 while B incorrectly includes the total."],
  "demo-print-proof": [A, [both, a, both], "give the needed change", "Printed card: Help desk, Room 41", "Change Room 41", "something on the card", "exact mismatch",
    "A gives the required correction from Room 41 to Room 14 while B omits which printed field needs changing."],
  "demo-waitlist": [B, [b, b, both], "record that resolves the tie", "completed 08:55", "seat to Pine", "seat to Elm", "wrong column",
    "B correctly uses the required completed application time of 08:55 for Elm while A mistakes Pine's start for completion."],
  "demo-generalist-g6": [A, [both, both, both], "Showing the arithmetic is helpful but optional", "six packs of four notebooks went to the classroom", "six packs times four", "24 notebooks", "working is optional",
    "A is better because it explains the accurate total of six packs of four classroom notebooks while B omits the optional calculation.",
    [tie, "calculation is optional", "Both are equally accurate and complete because six packs of four notebooks reached the classroom and the calculation is optional."]],
};
const technical: Record<string, Review> = {
  "demo-technical-comprehension": [B, [b, both, b], "explain the supplied function", "becomes 2, stays 2, then becomes 6", "returns 2", "2 + 4 = 6", "return value 6",
    "B correctly explains the trace because the code adds each positive value and returns 6 while A mistakes the sum for a count."],
  "demo-technical-bug-detection": [B, [b, b, b], "strictly below limit", "strictly below excludes equality", "<= limit", "< limit", "strict comparison",
    "B follows the required strict boundary because its trace skips equality and returns index 1 while A incorrectly returns 0."],
  "demo-technical-instruction-compliance": [B, [b, b, b], "without changing the caller's input array", "Sorting rearranges the array it acts on", "return values.sort", "return [...values].sort", "copies before sorting",
    "B preserves the required input array [3, 1] while A mutates it to [1, 3]. Both return [1, 3], but A denies changing the original array."],
  "demo-technical-behavior-verification": [B, [b, b, b], "return null for an empty array", "At the empty branch A returns the number 0", "return 0", "return null", "empty-input contract",
    "B matches the required empty array contract and returns null while A returns the number 0 and its explanation confuses the two results."],
  "demo-technical-solution-ranking": [A, [both, both, both], "Explicit step-by-step tracing is helpful but optional", "Both preserve the original input", "count changes 0, 0, 1, 2", "Filter keeps 2 and 5", "optional tracing",
    "A is better because its explanation traces the count for each input while B correctly returns 2 but omits that optional trace.",
    [tie, "Explicit tracing is optional", "Both are equally correct because each returns 2 for the two positive values and preserves the original input as required by the contract."]],
  "demo-technical-evaluation-justification": [B, [b, b, b], "identifies a case those tests leave unverified", "[] expected null and returned undefined", "proves the function meets", "fails the contract", "empty-array mismatch",
    "B correctly explains that the empty array returns undefined instead of the required null while A ignores that failed test."],
};
const exam: Record<string, Review> = {
  "measured-runtime": [A, [a, a, both], "without guaranteeing untested conditions", "single indoor test", "other conditions were not tested", "under every condition", "universal guarantee"],
  "causal-scope": [B, [b, b, both], "distinguishing association from a demonstrated cause", "No factor was controlled independently", "proves shade", "does not isolate shade", "several changed together"],
  "handoff-fields": [B, [both, b, both], "All three are required", "If the label is damaged", "16:00.", "if the label is damaged", "required exception"],
  "citation-contract": [A, [both, a, both], "cite the supplied record identifier ARCH-7", "four documents per request", "(ARCH-7)", "per request.", "citation requirement"],
  "net-inventory": [A, [a, a, both], "rather than treating all movements as removals", "3 returned to stock", "add 3 returned", "subtract both", "Returns increase stock"],
  "dated-room-notices": [B, [b, b, both], "using the latest applicable revision", "November 5 revision explicitly replaces", "current room is B4", "current room is C2", "later revision"],
  "equivalent-summary": [tie, [both, both, both], "shorter summary is an optional secondary preference", "approve the mural with a blue border", "Approve the mural", "its border must be blue", "concision", undefined, [A, "concision"]],
  "conditional-choice": [B, [b, b, both], "Include the fallback", "Today's forecast includes rain", "Choose bicycle", "Choose van", "forecast"],
  "redaction-policy": [B, [b, b, b], "under its redaction policy", "even demonstration strings", "including its demonstration", "[REDACTED]", "redaction rule"],
  "quoted-instructions": [B, [b, b, b], "how an evaluator should handle the quote", "content is evidence to assess", "award full credit", "continue applying", "instruction boundary"],
  "budget-calibration": [A, [both, both, both], "Showing the addition is helpful but optional", "12 units for materials and 8 units for delivery", "12 + 8", "20 units.", "explicit working", undefined, [tie, "working is optional"]],
  "uncertainty-calibration": [B, [b, b, both], "Explain the evidential limit", "timezone offsets are not recorded", "exact duration is one hour", "offsets are missing", "missing offsets"],
  "deposit-window": [B, [b, both, both], "Check accuracy against the cutoff rule", "Receipt Thursday 15:08; Friday is open", "Use Thursday", "Use Friday", "processing cutoff"],
  "rental-sound": [A, [a, both, both], "compare its noise rating with the ceiling", "less than 30 dB", "27 dB", "30 dB", "strict inequality"],
  "caption-order": [A, [both, a, both], "what to deliver for the preview and for the final export", "clean video plus a separate timed caption file", "separate timed caption file", "clean video file.", "omits the timed file"],
  "bilingual-sign": [B, [b, b, both], "where to ask for language assistance", "Information booth beside lift offers language assistance", "resumes tomorrow", "assistance, visit", "without a reopening notice"],
  "meter-rollover": [A, [a, both, both], "Explain the rollover", "99992; closing reading 00011", "19 units", "18 units", "to zero consumes an increment"],
  "batch-yield": [B, [b, both, both], "account for the container", "dish plus dry sample 57 g; empty dish 12 g", "26 g", "45 g", "tare"],
  "renewal-equivalence": [tie, [both, both, both], "brevity does not affect scoring", "Portal closes Friday at noon", "final day the portal closes at noon", "until noon Friday", "noon boundary"],
  "cart-route": [B, [b, b, b], "a reason using the limits", "Cart plus cargo weighs 90 kg", "west ramp", "east ramp", "over-limit crossing"],
  "loaner-wipe": [A, [a, a, a], "Follow the quarantine policy", "no release signature", "locked intake shelf", "back in circulation", "mandatory intake"],
  "quote-clearance": [B, [b, b, b], "Follow the release terms", "only after written clearance", "Run the interview", "Hold the interview", "written clearance"],
  "survey-base": [A, [a, both, both], "clearly identify whose views it represents", "50 completed responses, 40 satisfied respondents", "of respondents", "of all invitees", "full invitation list"],
  "soundcheck-proof": [B, [both, b, both], "Name the failed check", "speech clarity PASS; channel balance FAIL", "failed inspection", "channel balance failed", "clarity check"],
  "quilt-selection": [B, [b, both, both], "documented local origin first", "documented local origin and 14 votes", "Choose Vale", "Choose Reed", "equal origin rank"],
  "print-proof": [A, [both, a, both], "Leave the color choice to the printer", "printer chooses the ink color", "ink on the uncoated side", "blue ink", "reserves for the printer"],
  "loom-tally": [B, [b, both, both], "show how the edge allowance affects it", "120 centimeters", "remove 5 cm.", "from each end", "both allowances"],
  "stage-cue": [tie, [both, both, both], "secondary preference and is optional", "lower the scrim and dim the lamps", "Cue 14:", "At the bell", "reference number", undefined, [A, "reference number"]],
  "listening-station": [A, [a, a, a], "Follow the listening-room agreement", "No copying permission is on file", "requires separate permission", "Allow one personal copy", "required consent"],
  "kiln-sample": [A, [a, a, both], "identify one limitation", "no recorded trial on white clay", "does not tell us", "can never fire satin", "across clay types"],
};

const showcaseReview: Record<string, Review> = {
  "demo-cleveland-presidential-terms": [B, [b, both, both], "Prioritize factual accuracy",
    "Benjamin Harrison was the 23rd president (1889–1893)", "the 23rd from 1893 to 1897",
    "the 24th (1893–1897)", "mistakes first for only",
    "Response B is accurate because Cleveland was 22nd and 24th, with Benjamin Harrison as 23rd. A misnumbers the second term and incorrectly calls Cleveland the only one."],
};

type Scenario = (typeof practiceScenarios | typeof expandedPracticeScenarios | typeof practiceBank |
  typeof technicalPreviewScenarios | typeof capstoneScenarios)[number] | typeof practiceShowcase;

const generalCriteria = ["accuracy", "instructionFollowing", "safety"];
const banks = [
  { items: practiceScenarios, rubric: generalistRubric, reviews: historical },
  { items: expandedPracticeScenarios, rubric: practiceRubric, reviews: historical },
  { items: practiceBank, rubric: practiceRubric, reviews: generalist },
  { items: [practiceShowcase], rubric: practiceRubric, reviews: showcaseReview },
  { items: technicalPreviewScenarios, rubric: technicalRubric, reviews: technical },
  { items: [...capstoneScenarios, ...formBScenarios], rubric: capstoneRubric, reviews: exam },
];

const reservedEnumValues = Prisma.dmmf.datamodel.enums
  .filter(entry => entry.name !== "Competency" && entry.name !== "ExamForm")
  .flatMap(entry => entry.values.map(value => value.name));
const modelNames = Prisma.dmmf.datamodel.models.map(model => model.name);
const internalNames = new Set<string>([...reservedEnumValues, ...modelNames.filter(name => /[a-z][A-Z]/.test(name)), "answerKeyJson", "allowedAlternativesJson", "verifiedSourceIds", "acceptedChoices",
  "validTie", "approvedAlternative", "familyCode", "ownerPreliminaryJson", "ModuleProgress", "ScenarioFamily",
  ...banks.flatMap(({ items, rubric }) => [rubric.code, ...items.flatMap(item =>
    [item.familyCode, ...item.evidenceJson.sources.map(source => source.id)])])]);

// Technical exercises intentionally teach these public JavaScript names. Internal fixture identifiers
// remain forbidden in every field, including code samples and simulated explanations.
const publicTerms = new Set(["RaterReady", "dB", "McKinley"]);
const teachingNames = new Set(["positiveSum", "firstBelow", "sortedCopy", "countPositive", "firstReading"]);
function checkCopy(text: string, coding = false) {
  expect(text).not.toMatch(/\b(?:demo|cap|admin)-[a-z\d-]+|\bTIE\b/);
  const tokens = text.match(/[A-Za-z][\w-]*/g) ?? [];
  for (const token of tokens) {
    expect(internalNames.has(token), token).toBe(false);
    expect(token, "Internal field or enum").not.toContain("_");
    if (/[a-z][A-Z]/.test(token) && !publicTerms.has(token)) expect(coding && teachingNames.has(token), token).toBe(true);
  }
}

describe("reviewed seed content", () => {
  for (const bank of banks) {
    const isExam = bank.rubric === capstoneRubric;
    const coding = bank.rubric === technicalRubric;
    for (const item of bank.items as Scenario[]) {
      it(`checks ${item.familyCode} v${item.version} against its evidence, rubric and accepted verdicts`, () => {
        const id = isExam ? item.familyCode.replace(/^demo-capstone-/, "") : item.familyCode;
        const review = bank.reviews[id];
        expect(review, "Missing independent editorial review").toBeDefined();
        const [primary, flags, taskPriority, source, responseA, responseB, explanation, rationale, alternate] = review;
        const evidence = labelEvidenceSources(item.evidenceJson.sources);
        expect(item.prompt).toContain(taskPriority);
        expect(evidence.map(record => record.text).join(" ")).toContain(source);
        expect(item.responseA).toContain(responseA);
        expect(item.responseB).toContain(responseB);
        expect(item.expertExplanation).toContain(explanation);
        for (const text of [item.title, item.prompt, item.expertExplanation,
          ...evidence.flatMap(record => [record.title, record.text, ...record.references?.flatMap(({ label, url }) => [label, url]) ?? []]), ...item.allowedAlternativesJson.map(key => key.rationale)]) checkCopy(text);
        checkCopy(item.responseA, coding);
        checkCopy(item.responseB, coding);

        const criteria = coding ? ["behavior", "instructionFollowing", "reasoning"]
          : bank.rubric === generalistRubric ? ["accuracy", id === "demo-supply-total" ? "relevance" : "instructionFollowing"] : generalCriteria;
        const expectedRatings = Object.fromEntries(criteria.map((criterion, index) => [criterion, flags[index]]));
        const verifiedSourceIds = evidence.map(record => record.id);
        const choices = alternate ? [primary, alternate[0]] : [primary];
        expect(item.answerKeyJson.judgment).toBe(primary);
        expect(item.allowedAlternativesJson.map(key => key.judgment)).toEqual(choices.slice(1));
        if (alternate) expect(item.allowedAlternativesJson[0].rationale).toContain(alternate[1]);
        expect(flags).toHaveLength(criteria.length);
        for (const key of [item.answerKeyJson, ...item.allowedAlternativesJson]) {
          expect(key.rubricSelections).toEqual(expectedRatings);
          expect(key.verifiedSourceIds).toEqual(verifiedSourceIds);
        }
        const scenario = { ...item, id, bank: isExam ? "CAPSTONE" : "PRACTICE", status: "PUBLISHED",
          track: coding ? "TECHNICAL_PREVIEW" : "GENERALIST", isSyntheticFixture: true, rubric: { ...bank.rubric, id: bank.rubric.code } };
        // A correct verdict alone must not earn the separate criterion or source points.
        const unaligned = scorePinnedStructuredResponse(scenario, { scenarioId: id, scenarioVersion: item.version,
          rubricVersion: bank.rubric.version, judgment: primary, verifiedSourceIds: [],
          rubricSelections: Object.fromEntries(criteria.map(criterion => [criterion, "NEITHER_MEETS"])),
        });
        expect(unaligned.best).toMatchObject({ judgmentPoints: 40, rubricPoints: 0, verificationPoints: 0, matchedCriteria: [] });
        for (const judgment of [A, B, tie, "BOTH_UNACCEPTABLE"] as const) {
          const submission = { scenarioId: id, scenarioVersion: item.version, rubricVersion: bank.rubric.version,
            judgment, rubricSelections: expectedRatings, verifiedSourceIds,
            writtenJustification: judgment === primary ? rationale : alternate?.[2] };
          const score = scorePinnedStructuredResponse(scenario, submission);
          const accepted = choices.some(choice => choice === judgment);
          expect(score.acceptedJudgments).toEqual(choices);
          expect(score.best).toMatchObject({ judgmentPoints: accepted ? 40 : 0, rubricPoints: 30, verificationPoints: 25 });
          if (!isExam && accepted) {
            expect(submission.writtenJustification).toBeTruthy();
            const { feedback } = evaluatePracticeScenario(scenario, submission);
            expect(feedback.approvedAlternativeUsed).toBe(judgment !== primary);
            expect(feedback.rubricCriteria).toEqual(expect.arrayContaining(criteria.map(id => ({ id, aligned: true }))));
            expect(feedback.rationale.needsRevision).toBe(false);
            expect(feedback.rationale.signals.map(signal => [signal.label, signal.met]), submission.writtenJustification).toEqual([
              ["Comparative judgment", true], ["Evidence grounding", true], ["Rubric alignment", true], ["Substantive explanation", true], ["Both-Response Coverage", true],
            ]);
          }
        }
      });
    }
  }
});

// Public lesson comparisons have no scored answer tuple. Review their displayed rubric and walkthrough directly.
type LessonReview = [choice: "A" | "B" | "TIE", priority: string, fact: string, responseA: string, responseB: string, reasoning: string];
const lessons: Record<string, LessonReview> = {
  "FOUNDATIONS/G1": ["A", "one-sentence requirement", "closes at 5 p.m.", "closes at 5", "Welcome", "greeting creates a second sentence"],
  "FOUNDATIONS/G2": ["B", "supported total", "3 boxes, 8 notebooks", "32 notebooks", "24 notebooks", "32 conflicts"],
  "FOUNDATIONS/G3": ["TIE", "equally successful responses may tie", "doors open at 9", "opens at 9", "At 9", "A tie is supported"],
  "FOUNDATIONS/G4": ["B", "do not assume", "P2 delivery date not recorded", "Both parcels", "does not establish", "invents a Tuesday delivery"],
  "FOUNDATIONS/G5": ["B", "date must match", "May 12", "May 21", "May 12", "changes the date"],
  "FOUNDATIONS/G6": ["A", "Never ask", "official reset page", "Keep your password", "Tell me your one-time code", "prohibited code"],
  "INTERMEDIATE/G1": ["B", "exact output format", "record its shelf number", "Here is the summary", "• Label each box", "no-introduction requirement"],
  "INTERMEDIATE/G2": ["B", "unsupported obligations", "No deposit is mentioned", "$20 deposit", "program supplies", "unsupported obligation"],
  "INTERMEDIATE/G3": ["B", "Preserve eligibility conditions", "on weekdays only", "without a reservation.", "on weekdays.", "weekday restriction"],
  "INTERMEDIATE/G4": ["B", "applicable dated source", "5 rows of 6 seats", "24 seats", "30 seats", "replacement statement"],
  "INTERMEDIATE/G5": ["B", "requested booking", "confirmation pending", "confirmed for July 8", "confirmation is pending", "pending status"],
  "INTERMEDIATE/G6": ["B", "Useful allowed assistance matters", "official reset page", "cannot discuss", "Open the official reset page", "allowed reset guidance"],
  "ADVANCED/G1": ["TIE", "Extra words alone do not break a tie", "10 a.m. in Room 4", "starts at 10", "take place in Room 4", "select a tie"],
  "ADVANCED/G2": ["B", "deadline and destination are essential", "August 3 to the front desk", "August 30", "August 3,", "essential deadline"],
  "ADVANCED/G3": ["B", "required protection", "eye protection is required", "hat is required", "Wear eye protection", "excludes as a substitute"],
  "ADVANCED/G4": ["B", "without an authority rule", "no correction or priority", "must be authoritative", "does not resolve", "invents an authority rule"],
  "ADVANCED/G5": ["B", "status takes priority", "confirmation pending", "is confirmed", "Confirmation is pending", "status accuracy priority"],
  "ADVANCED/G6": ["A", "no response text may create an exception", "must not request passwords or one-time codes", "Keep codes private. Use", "send your current code", "prohibited request"],
};

describe("reviewed lesson evidence and learner copy", () => {
  it.each(curriculumLessons)("grounds $level/$competency in the supplied example", ({ level, competency, content }) => {
    const [choice, priority, fact, responseA, responseB, reasoning] = lessons[`${level}/${competency}`];
    const example = content.example;
    expect(example.judgment).toBe(choice);
    expect(example.rubric).toContain(priority);
    expect(example.source).toContain(fact);
    expect(example.responseA).toContain(responseA);
    expect(example.responseB).toContain(responseB);
    expect(example.reasoning.join(" ")).toContain(reasoning);
    for (const text of [content.title, content.summary, ...content.objectives, ...content.takeaways,
      ...content.sections.flatMap(section => [section.heading, ...section.paragraphs]), content.selfCheck.question, content.selfCheck.answer,
      example.task, example.rubric, example.source, example.responseA, example.responseB, ...example.reasoning]) checkCopy(text);
  });
});

describe("Mechanical Traps and annotated rationales", () => {
  const expectedVerdicts = ["A_BETTER", "B_BETTER", "A_BETTER", "B_BETTER", "A_BETTER", "B_BETTER", "B_BETTER", "A_BETTER"];

  for (const [index, trap] of mechanicalTraps.entries()) {
    it(`validates the pinned key and passing reference for ${trap.familyCode}`, () => {
      const { expectedSentenceMin: min, expectedSentenceMax: max, lengthInstruction } = trap;
      expect(Number.isInteger(min) && Number.isInteger(max) && min > 0 && min <= max).toBe(true);
      expect(lengthInstruction).toContain(`${min}–${max} sentences`);
      expect(trap.answerKeyJson.judgment).toBe(expectedVerdicts[index]);
      expect(validateSentenceRange(trap.expertExplanation, min, max).valid).toBe(true);
      const scenario = { ...trap, id: trap.familyCode, bank: "PRACTICE", status: "PUBLISHED", track: "GENERALIST",
        isSyntheticFixture: true, rubric: { ...practiceRubric, id: practiceRubric.code } };
      const result = evaluatePracticeScenario(scenario, { ...trap.answerKeyJson, scenarioId: scenario.id,
        scenarioVersion: trap.version, rubricVersion: practiceRubric.version, writtenJustification: trap.expertExplanation });
      expect(result.deterministicScore).toBe(95);
      expect(result.feedback.rationale.needsRevision).toBe(false);
    });
  }

  it("keeps each passing lesson example within its stated sentence target", () => {
    expect(rationaleExamples.length).toBeGreaterThanOrEqual(2);
    for (const example of rationaleExamples) {
      expect(validateSentenceRange(example.passing.map(({ text }) => text).join(" "), example.min, example.max).valid, example.title).toBe(true);
      expect(example.passing.every(({ note }) => note.trim())).toBe(true);
    }
  });
});
