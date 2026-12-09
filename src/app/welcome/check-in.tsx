"use client";

import Link from "next/link";
import type { WorkflowLabProgress } from "@prisma/client";
import { useEffect, useRef, useState } from "react";
import { recommendWelcomeStartingLevel, welcomeQuestions, type WelcomeAnswers } from "../../lib/welcome-check-in";
import { learningLevels } from "../../lib/learning-content";
import { LevelChoices } from "../components/level-choices";
import { completeWelcomeCheckIn } from "../learning/actions";
import { WorkflowLabNotice } from "../components/workflow-lab-promotion";
import { PromptingLabRecommendation } from "@/components/labs/PromptingLabRecommendation";
import { setPromptingLabRecommended } from "@/components/labs/prompting-lab-progress";

/** Optional local self-report: named fieldsets, a focused result heading and unchanged DOM order support keyboard/mobile use. Only an explicit level choice invokes persistence. */
export function WelcomeCheckIn({ userId, savedProgress }: { userId: string; savedProgress: WorkflowLabProgress }) {
  const [answers, setAnswers] = useState<WelcomeAnswers>({});
  const [recommendation, setRecommendation] = useState<ReturnType<typeof recommendWelcomeStartingLevel> | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (recommendation) resultHeading.current?.focus(); }, [recommendation]);
  const level = learningLevels.find((item) => item.code === recommendation?.suggestedLevel);
  const workflowLabRecommended = recommendation?.showWorkflowLab === true;
  const recommendationField = workflowLabRecommended && <input type="hidden" name="workflowLabRecommended" value="true" />;
  const skipHref = "/onboarding#direct-path-heading";

  return <>
    {/* Skipping and choosing directly never submit answers or change a previously chosen level. */}
    <nav className="welcome-actions" aria-label="Choose your starting route">
      <Link href={skipHref} className="inline-link">Skip the check-in and choose any level</Link>
      <a href="#welcome-levels-heading" className="inline-link">Choose a level directly</a>
    </nav>
    <section className="learning-section" aria-labelledby="welcome-questions-heading">
      <h2 id="welcome-questions-heading">A Little About Your Starting Point</h2>
      <p>Answer any of these three questions, or leave them open. There are no wrong answers and no time limit.</p>
      {/* No answer-submission form: even without JavaScript these local selections cannot become a GET query or a server mutation. */}
      <div className="diagnostic-form welcome-check-in">
        {welcomeQuestions.map((question) => <fieldset key={question.topic} aria-describedby={`welcome-${question.topic}-hint`}>
          <legend>{question.title}</legend><p id={`welcome-${question.topic}-hint`}>{question.description}</p>
          {question.options.map((option) => <label key={option.value} className="radio-choice">
            <input type="radio" name={question.topic} value={option.value} checked={answers[question.topic] === option.value}
              onChange={() => { setAnswers((previous) => ({ ...previous, [question.topic]: option.value })); setRecommendation(null); }} />
            <span>{option.label}</span>
          </label>)}
        </fieldset>)}
        <button type="button" className="primary-button" onClick={() => {
          const suggestion = recommendWelcomeStartingLevel(answers);
          setPromptingLabRecommended(userId, suggestion.showPromptingLab);
          setRecommendation(suggestion);
        }}>Show my starting suggestion</button>
      </div>
    </section>
    {recommendation && <section className="welcome-recommendation learning-section" aria-labelledby="welcome-result-heading">
      <h2 id="welcome-result-heading" ref={resultHeading} tabIndex={-1}>A Starting Point for You</h2>
      <p role="status">Your starting suggestion is ready. Your learning level changes only when you choose one.</p>
      <h3>{level?.title ?? "Choose Any Starting Level"}</h3>
      <p>{recommendation.explanation}</p>
      {recommendation.answeredCount > 0 && recommendation.answeredCount < 3 && <p>You left some questions open. This is a gentle starting suggestion, not a judgment of your ability.</p>}
      <p>You can accept this suggestion or choose any other level below. Switch anytime; completed lessons stay saved.</p>
      {recommendation.showPromptingLab && <PromptingLabRecommendation userId={userId} welcome />}
      <WorkflowLabNotice userId={userId} savedProgress={savedProgress} recommended={workflowLabRecommended} placement="welcome" />
      {level && <form action={completeWelcomeCheckIn}><input type="hidden" name="level" value={level.code} />
        {recommendationField}
        <button type="submit" className="primary-button">Start with {level.title}</button>
      </form>}
      <Link href={skipHref} className="inline-link">Skip this suggestion and choose any level</Link>
    </section>}
    <section className="learning-section" aria-labelledby="welcome-levels-heading">
      <h2 id="welcome-levels-heading" tabIndex={-1}>Choose Any Learning Level</h2>
      <p>Every level is open, with or without this check-in. A suggestion is your choice to make.</p>
      <LevelChoices action={completeWelcomeCheckIn} suggested={recommendation?.suggestedLevel} fields={recommendationField} />
    </section>
  </>;
}
