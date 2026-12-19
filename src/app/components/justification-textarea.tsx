import type { ComponentPropsWithoutRef } from "react";
import { validateSentenceRange } from "../../lib/sentence-count";

type JustificationProps = ComponentPropsWithoutRef<"textarea"> & {
  id: string;
  value: string;
  target: {
    expectedSentenceMin: number | null;
    expectedSentenceMax: number | null;
    lengthInstruction: string | null;
  };
};

/** Derive guidance from the controlled draft so edits, restores and slot changes share one count. */
export function JustificationTextarea({ target, ...props }: JustificationProps) {
  const { expectedSentenceMin: min, expectedSentenceMax: max, lengthInstruction } = target;
  if (min == null && max == null) return <textarea {...props} />;

  const { count, status } = validateSentenceRange(props.value, min, max);
  const range = min == null ? `up to ${max}` : max == null ? `at least ${min}` : `${min}–${max}`;
  const state = props.value.trim() ? status : "empty";
  const feedback = { empty: "", ok: "Within range", "too-short": "Too short", "too-long": "Too long" }[state];
  const noticeId = `${props.id}-target`;
  const counterId = `${props.id}-count`;
  const tipId = `${props.id}-capitalization-tip`;
  // Compare punctuation groups with the authoritative count for display guidance only.
  const endings = state === "too-short" ? props.value.match(/[\p{L}\p{N}][.!?]+(?=["'”’)]*(?:\s|$))/gu)?.length ?? 0 : 0;
  const showTip = endings > 1 && endings > count;
  const description = [props["aria-describedby"], noticeId, counterId, showTip ? tipId : undefined].filter(Boolean).join(" ");
  const instruction = lengthInstruction?.trim();

  return <>
    <p id={noticeId} className="sentence-target exam-material">
      {!instruction?.includes(range) && <strong>Target: {range} sentences. </strong>}
      {instruction}
    </p>
    <textarea {...props} aria-describedby={description} />
    <p id={counterId} className="sentence-count" data-state={state} aria-live="polite" aria-atomic="true">
      Sentences: {count} / {range}{feedback && <span> · {feedback}</span>}
    </p>
    {showTip && <p id={tipId} className="field-hint">Tip: Start each sentence with a capital letter so the counter detects it.</p>}
  </>;
}
