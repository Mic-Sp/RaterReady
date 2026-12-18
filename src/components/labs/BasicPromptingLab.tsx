"use client";

import Link from "next/link";
import { TourContext } from "@/app/components/tour/context";
import { steps } from "@/app/components/tour/playback";
import { useContext, useRef, useState } from "react";
import { SyntheticDisclosure } from "@/app/components/demo-badge";
import { StatusBadge } from "@/app/components/status-badge";
import { promptingLabCopy, promptingModules } from "@/data/basicPromptingLab";

import { completePromptingModule, resetPromptingProgress, useCompletedPromptingModules } from "./prompting-lab-progress";

const allUpgrades = 7;

function ModulePanel({ index, onAnswer, onNext }: {
  index: number;
  onAnswer: () => void;
  onNext: () => void;
}) {
  const lesson = promptingModules[index];
  const [structured, setStructured] = useState(false);
  const [upgrades, setUpgrades] = useState(allUpgrades);
  const [answerIndex, setAnswerIndex] = useState<number | null>(null);
  const tour = useContext(TourContext);
  const preview = tour && steps[tour.index].url === "/learn/prompting-lab";
  const original = structured ? upgrades : 0;
  // Derive a temporary selection without touching the learner's choices or completion handlers.
  const firstUnchecked = lesson.upgrades.findIndex((_, i) => !(original & (1 << i)));
  const selected = preview && firstUnchecked >= 0 ? original | (1 << firstUnchecked) : original;
  const output = lesson.outputs[selected];
  const activeUpgrades = lesson.upgrades.filter((_, i) => (selected & (1 << i)) !== 0);

  function toggleUpgrade(index: number) {
    const next = selected ^ (1 << index);
    setStructured(next !== 0);
    // When returning to the structured preset from an empty selection, start with all three.
    setUpgrades(next || allUpgrades);
  }

  return <section id="prompting-module" className="workflow-setup-card" aria-labelledby="prompting-module-title">
    <p className="workflow-step-position">Module {index + 1} of {promptingModules.length}</p>
    <h3 id="prompting-module-title">{lesson.title}</h3>
    <p>{lesson.objective}</p>
    {lesson.source && <aside className="workflow-source" aria-label="Source Note">
      <SyntheticDisclosure />
      <p><strong>Source Note</strong></p>
      <p>{lesson.source}</p>
    </aside>}
    <fieldset className="workflow-os mt-4">
      <legend>Compare Mode</legend>
      <div className="flex flex-wrap gap-2">
        {["Weak Prompt", "Structured Prompt"].map((label, i) => <label className="workflow-os-option" key={label}>
          <input type="radio" name="prompt-mode" checked={(selected !== 0) === (i === 1)} onChange={() => setStructured(i === 1)} />
          <span>{label}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset className="workflow-os" data-tour="prompt-upgrades">
      <legend>Prompt Upgrades</legend>
      <div className="flex flex-wrap gap-2">
        {lesson.upgrades.map((upgrade, i) => <label className="workflow-os-option" key={upgrade.label}>
          <input type="checkbox" checked={(selected & (1 << i)) !== 0} onChange={() => toggleUpgrade(i)} />
          <span>{upgrade.label}</span>
        </label>)}
      </div>
    </fieldset>
    <div className="workflow-card-body" data-tour="prompt-preview">
      <section className="workflow-example min-w-0" aria-labelledby="prompt-preview-title">
        <h4 id="prompt-preview-title" className="font-bold">Prompt Preview</h4>
        <p>{lesson.prompt} {activeUpgrades.map(upgrade => <strong key={upgrade.label}> {upgrade.addition}</strong>)}</p>
      </section>
      <section className="workflow-example min-w-0" aria-labelledby="output-preview-title">
        <h4 id="output-preview-title" className="font-bold">AI Output Preview</h4>
        <SyntheticDisclosure />
        {typeof output === "string" ? <p>{output}</p> : <ul className="list-disc pl-5">{output.map(line => <li key={line}>{line}</li>)}</ul>}
      </section>
    </div>
    <aside className="workflow-try mt-3" aria-labelledby="prompt-change-title">
      <h4 id="prompt-change-title" className="font-bold">What Changed and Why</h4>
      <div aria-live="polite" aria-atomic="true">
        {activeUpgrades.length ? <ul>{activeUpgrades.map(upgrade => <li key={upgrade.label}>
          <strong>{upgrade.label}.</strong> {upgrade.improvement}
        </li>)}</ul> : <p>{lesson.baselineObservation}</p>}
      </div>
    </aside>
    <aside className="workflow-source" aria-labelledby="rater-note-title">
      <h4 id="rater-note-title" className="font-bold">Why It Matters for Raters</h4>
      <p>{lesson.raterNote}</p>
    </aside>
    <section className="workflow-micro-check" aria-labelledby="quick-check-title">
      <h4 id="quick-check-title">Quick Check</h4>
      <fieldset className="workflow-check-choices">
        <legend>{lesson.question}</legend>
        {lesson.answers.map((answer, i) => <label className="radio-choice" key={answer.label}>
          <input type="radio" name="quick-check" checked={answerIndex === i} onChange={() => {
            setAnswerIndex(i);
            onAnswer();
          }} />
          <span>{answer.label}</span>
        </label>)}
      </fieldset>
      <p className="workflow-check-feedback" role="status">{answerIndex !== null && lesson.answers[answerIndex].feedback}</p>
    </section>
    {index < promptingModules.length - 1 && <div className="workflow-step-actions">
      <button type="button" className="secondary-button workflow-fit-button" onClick={onNext}>Next Module</button>
    </div>}
  </section>;
}

/** Run ungraded synthetic comparisons in the browser and persist only completed module IDs. */
export function BasicPromptingLab() {
  const [active, setActive] = useState(0);
  const moduleButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [resetCount, setResetCount] = useState(0);
  const completed = useCompletedPromptingModules();

  return <section aria-labelledby="prompting-modules-title">
    <h2 id="prompting-modules-title">Prompting Modules</h2>
    <div className="workflow-progress">
      <p role="status"><strong>{completed.length} of {promptingModules.length} Modules Completed</strong></p>
      <button type="button" className="text-button workflow-reset" onClick={() => {
        resetPromptingProgress();
        setActive(0);
        setResetCount(count => count + 1);
      }}>Reset Progress</button>
    </div>
    <nav className="workflow-step-nav" aria-label="Prompting Modules">
      <ol className="workflow-step-list">
        {promptingModules.map((lesson, i) => <li key={lesson.id}>
          <button ref={button => { moduleButtons.current[i] = button; }} type="button" aria-current={active === i ? "step" : undefined} aria-controls="prompting-module" onClick={() => setActive(i)}>
            <span>{lesson.title}</span>
            {active === i && <span className="workflow-current">Current Module</span>}
            {completed.includes(lesson.id) && <StatusBadge tone="success">Completed</StatusBadge>}
          </button>
        </li>)}
      </ol>
    </nav>
    <ModulePanel key={`${active}-${resetCount}`} index={active} onAnswer={() => completePromptingModule(promptingModules[active].id)} onNext={() => {
      setActive(active + 1);
      moduleButtons.current[active + 1]?.focus();
    }} />
    {completed.length === promptingModules.length && <section className="workflow-finish-panel" aria-labelledby="prompting-finish-title">
      <h3 id="prompting-finish-title">Lab Complete</h3>
      <p>{promptingLabCopy.completion}</p>
      <div className="workflow-actions"><Link href="/practice" className="primary-button button-link">Start Rubric Practice</Link></div>
    </section>}
    <div className="workflow-actions"><Link href="/learn" className="inline-link">Back to Learn</Link></div>
  </section>;
}
