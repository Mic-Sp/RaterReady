"use client";

import { useEffect, useId, useRef, useState } from "react";

const steps = [
  {
    label: "Learn",
    title: "Learn the Evaluation Method",
    description: "Work through Foundations, Intermediate, and Advanced lessons. Learn to read a rubric, compare responses fairly, and explain your judgment with evidence.",
  },
  {
    label: "Practice",
    title: "Practice with Feedback",
    description: "Compare two synthetic AI responses, apply the rubric, and check the supplied evidence. Submit your evaluation for feedback and retry at your own pace.",
  },
  {
    label: "Exam",
    title: "85%+ Qualification Exam",
    description: "Apply the same skills independently in the timed Generalist Qualification Exam. A finalized score of 85% or higher is required to pass.",
  },
  {
    label: "Credential",
    title: "Owner-Reviewed Credential and Opportunities",
    description: "After the owner finalizes a passing result, you earn a RaterReady credential and can access curated opportunities. You choose whether to share your credential publicly.",
  },
] as const;

/** Open an optional product overview in place using the browser’s modal focus and Escape behavior. */
export function ProductWalkthrough() {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;

  useEffect(() => {
    if (dialog.current?.open) stepTitle.current?.focus();
  }, [index]);

  return <>
    <button type="button" ref={trigger} className="walkthrough-trigger" aria-label="How It Works" title="How It Works"
      aria-haspopup="dialog" aria-controls={id} onClick={() => {
        dialog.current?.showModal();
        title.current?.focus();
      }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
        aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9a2.5 2.5 0 1 1 4.1 1.9c-1.1.9-1.6 1.3-1.6 2.6m0 2.7h.01" />
      </svg>
      <span className="walkthrough-trigger-label">How It Works</span>
    </button>
    <dialog ref={dialog} id={id} className="product-walkthrough" aria-labelledby={`${id}-title`}
      onClose={() => {
        setIndex(0);
        trigger.current?.focus();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll("button");
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        const focused = document.activeElement;
        const wrapTo = event.shiftKey ? (focused === first || focused === title.current) && last : focused === last && first;
        if (wrapTo) {
          event.preventDefault();
          wrapTo.focus();
        }
      }}>
      <div className="walkthrough-heading">
        <h2 id={`${id}-title`} ref={title} tabIndex={-1}>How RaterReady Works</h2>
        <button type="button" className="walkthrough-close" onClick={() => dialog.current?.close()} aria-label="Close Walkthrough">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <ol className="walkthrough-steps" aria-label="Walkthrough steps" role="list">
        {steps.map(({ label }, position) => <li key={label}>
          <button type="button" aria-current={index === position ? "step" : undefined} aria-label={`Step ${position + 1}: ${label}`}
            onClick={() => setIndex(position)}>
            <span>{position + 1}</span><span className="walkthrough-step-label">{label}</span>
          </button>
        </li>)}
      </ol>
      <section className="walkthrough-stage" aria-labelledby={`${id}-stage`}>
        <p className="field-hint" id={`${id}-position`}>Step {index + 1} of {steps.length}</p>
        <h3 id={`${id}-stage`} ref={stepTitle} tabIndex={-1} aria-describedby={`${id}-position`}>{step.title}</h3>
        <p>{step.description}</p>
      </section>
      <div className="walkthrough-actions">
        {index > 0 && <button type="button" className="secondary-button" onClick={() => setIndex(index - 1)}>Back</button>}
        {last ? <button type="button" className="primary-button" onClick={() => dialog.current?.close()}>Done</button>
          : <button type="button" className="primary-button" onClick={() => setIndex(index + 1)}>Next</button>}
      </div>
    </dialog>
  </>;
}
