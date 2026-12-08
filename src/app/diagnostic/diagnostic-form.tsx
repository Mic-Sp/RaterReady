"use client";

import { headingTitle } from "../../lib/heading-title";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { competencies, diagnosticTasks } from "../../lib/learning-content";
import { diagnosticAnswersSchema, type DiagnosticAnswers } from "../../lib/diagnostic-answers";
import { AssessmentDraftStatus, useAssessmentSession, useQuizDraftPersistence } from "../components/assessment-draft";
import { SyntheticText } from "../components/demo-badge";
import { saveDiagnosticAnswers, submitDiagnostic } from "./actions";

const localDiagnostic = z.object({ revision: z.number().int().nonnegative(), answers: diagnosticAnswersSchema });

/** Restore this question bank's selections, then ask the guarded action to save or finish them. */
export function DiagnosticForm({ userId, version, initialRevision, initialAnswers, completed = false }: {
  userId: string; version: number; initialRevision: number; initialAnswers: DiagnosticAnswers; completed?: boolean;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState(initialAnswers);
  const [busy, setBusy] = useState(false);
  const [conflictingRevision, setConflictingRevision] = useState<number | null>(null);
  const stale = conflictingRevision !== null;
  const [error, setError] = useState("");
  const local = useQuizDraftPersistence<z.infer<typeof localDiagnostic>>(userId, `diagnostic:${version}`, completed, raw => {
    const saved = localDiagnostic.parse(raw);
    setAnswers(saved.answers);
    setConflictingRevision(saved.revision !== initialRevision && JSON.stringify(saved.answers) !== JSON.stringify(initialAnswers) ? saved.revision : null);
  });
  const auth = useAssessmentSession(userId, !completed, local.flush);
  function edit(next: DiagnosticAnswers, revision = conflictingRevision ?? initialRevision) {
    setAnswers(next);
    local.stage({ revision, answers: next });
  }
  if (completed) return null;
  return <form action={submitDiagnostic} className="diagnostic-form" aria-busy={busy} onSubmit={async event => {
    event.preventDefault();
    if (busy || stale) return;
    const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    setBusy(true);
    local.flush();
    try {
      if (!await auth.refresh()) return;
      const notice = await saveDiagnosticAnswers(form);
      if (notice === "session-denied") { auth.expired(); return; }
      if (notice === "already-completed") { router.replace("/diagnostic"); return; }
      if (notice !== "completed" && notice !== "saved") {
        setError("Selections could not be saved. Choose at least one answer for feedback, or reload to check for a newer server draft.");
        return;
      }
      if (notice === "completed") local.clear();
      else { local.stage({ revision: initialRevision + 1, answers }); local.flush(); }
      router.push(`/diagnostic?notice=${notice}`);
    } catch (error) {
      await auth.recover(error);
      setError("The server could not confirm your request. Your selections are still here.");
    } finally { setBusy(false); }
  }}>
    <input type="hidden" name="revision" value={initialRevision} />
    <input type="hidden" name="expectedUserId" value={userId} />
    <AssessmentDraftStatus status={local.status} loginHref={auth.loginHref} />
    {error && <p role="status">{error}</p>}
    {stale && <p>The server draft changed. Review your restored selections. <button type="button" onClick={() => { setConflictingRevision(null); edit(answers, initialRevision); }}>Continue with these selections</button> <button type="button" onClick={() => { setConflictingRevision(null); edit(initialAnswers, initialRevision); }}>Use server selections</button></p>}
    {diagnosticTasks.map((task, index) => <fieldset disabled={busy} key={task.competency}><legend>Question {index + 1} · <SyntheticText disclosedAbove rebrand>{headingTitle(competencies.find((item) => item.code === task.competency)!.title)}</SyntheticText></legend>
      <p id={`${task.competency}-prompt`}><SyntheticText disclosedAbove>{task.prompt}</SyntheticText></p>
      {task.options.map((option, index) => <label className="radio-choice" key={option}>
        <input type="radio" name={task.competency} value={String(index)} checked={answers[task.competency] === String(index)} onChange={() => edit({ ...answers, [task.competency]: String(index) })} aria-describedby={`${task.competency}-prompt`} />
        <span><SyntheticText disclosedAbove>{option}</SyntheticText></span>
      </label>)}
    </fieldset>)}
    <p>You can leave areas unanswered. Unanswered areas receive “Not observed” feedback.</p>
    <button className="secondary-button" disabled={busy || stale} type="submit" name="intent" value="save">Save selections for later</button>
    <button className="primary-button" disabled={busy || stale} type="submit" name="intent" value="finish">Get advisory feedback</button>
  </form>;
}
