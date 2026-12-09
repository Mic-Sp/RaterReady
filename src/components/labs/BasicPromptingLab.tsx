"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { DemoBadge } from "@/app/components/demo-badge";
import { StatusBadge } from "@/app/components/status-badge";
import { promptingLabCopy, promptingModules } from "@/data/basicPromptingLab";

const storageKey = "raterready_prompt_lab_v1";
const progressEvent = "prompting-lab-progress";
const allUpgrades = 7;

function readSavedProgress() {
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function serverSnapshot() {
  return null;
}

function subscribeToProgress(notify: () => void) {
  function storageChanged(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) notify();
  }
  window.addEventListener("storage", storageChanged);
  window.addEventListener(progressEvent, notify);
  return () => {
    window.removeEventListener("storage", storageChanged);
    window.removeEventListener(progressEvent, notify);
  };
}

function completedModules(saved: string | null): string[] {
  try {
    const value: unknown = JSON.parse(saved ?? "[]");
    if (Array.isArray(value)) return promptingModules.map(({ id }) => id).filter(id => value.includes(id));
  } catch {
    // An unreadable save can be replaced on the next check.
  }
  return [];
}

function ModulePanel({ index, onAnswer, onNext }: {
  index: number;
  onAnswer: () => void;
  onNext: () => void;
}) {
  const lesson = promptingModules[index];
  const [structured, setStructured] = useState(false);
  const [upgrades, setUpgrades] = useState(allUpgrades);
  const [answerIndex, setAnswerIndex] = useState<number | null>(null);
  const selected = structured ? upgrades : 0;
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
      <DemoBadge />
      <p><strong>Source Note</strong></p>
      <p>{lesson.source}</p>
    </aside>}
    <fieldset className="workflow-os mt-4">
      <legend>Compare Mode</legend>
      <div className="flex flex-wrap gap-2">
        {["Weak Prompt", "Structured Prompt"].map((label, i) => <label className="workflow-os-option" key={label}>
          <input type="radio" name="prompt-mode" checked={structured === (i === 1)} onChange={() => setStructured(i === 1)} />
          <span>{label}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset className="workflow-os">
      <legend>Prompt Upgrades</legend>
      <div className="flex flex-wrap gap-2">
        {lesson.upgrades.map((upgrade, i) => <label className="workflow-os-option" key={upgrade.label}>
          <input type="checkbox" checked={(selected & (1 << i)) !== 0} onChange={() => toggleUpgrade(i)} />
          <span>{upgrade.label}</span>
        </label>)}
      </div>
    </fieldset>
    <div className="workflow-card-body">
      <section className="workflow-example min-w-0" aria-labelledby="prompt-preview-title">
        <h4 id="prompt-preview-title" className="font-bold">Prompt Preview</h4>
        <p>{lesson.prompt} {activeUpgrades.map(upgrade => <strong key={upgrade.label}> {upgrade.addition}</strong>)}</p>
      </section>
      <section className="workflow-example min-w-0" aria-labelledby="output-preview-title">
        <h4 id="output-preview-title" className="font-bold">AI Output Preview</h4>
        <DemoBadge />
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
  const [sessionProgress, setSessionProgress] = useState<string[] | null>(null);
  // The server and first hydration render share an empty snapshot before reading browser storage.
  const saved = useSyncExternalStore(subscribeToProgress, readSavedProgress, serverSnapshot);
  const completed = sessionProgress ?? completedModules(saved);

  function saveProgress(ids: string[]) {
    try {
      if (ids.length) window.localStorage.setItem(storageKey, JSON.stringify(ids));
      else window.localStorage.removeItem(storageKey);
      setSessionProgress(null);
      window.dispatchEvent(new Event(progressEvent));
    } catch {
      setSessionProgress(ids);
    }
  }

  function markComplete() {
    const ids = sessionProgress ?? completedModules(readSavedProgress());
    const { id } = promptingModules[active];
    if (!ids.includes(id)) saveProgress([...ids, id]);
  }

  return <section aria-labelledby="prompting-modules-title">
    <h2 id="prompting-modules-title">Prompting Modules</h2>
    <div className="workflow-progress">
      <p role="status"><strong>{completed.length} of {promptingModules.length} Modules Completed</strong></p>
      <button type="button" className="text-button workflow-reset" onClick={() => {
        saveProgress([]);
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
    <ModulePanel key={`${active}-${resetCount}`} index={active} onAnswer={markComplete} onNext={() => {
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
