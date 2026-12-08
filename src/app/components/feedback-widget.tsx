"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { feedbackCategories, isFeedbackPath } from "../../lib/feedback";
import { submitFeedback } from "./feedback-action";

/** Mount a fresh draft per learner route and keep the timed exam workspace clear. */
export function FeedbackWidget() {
  const path = usePathname();
  return isFeedbackPath(path) ? <FeedbackDialog key={path} path={path} /> : null;
}

function FeedbackDialog({ path }: { path: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!sent) return;
    const timeout = window.setTimeout(() => setSent(false), 8000);
    return () => window.clearTimeout(timeout);
  }, [sent]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const problem = await submitFeedback({ category: data.get("category"), message: data.get("message"), path });
      if (problem) setError(problem);
      else {
        form.reset();
        setSent(true);
        dialog.current?.close();
      }
    } catch {
      setError("We could not confirm your submission. Check your connection and sign-in.");
    } finally { setBusy(false); }
  }

  return <>
    <div className="feedback-corner">
      <span role="status">{sent && "Feedback sent. Thank you."}</span>
      <button type="button" ref={trigger} aria-haspopup="dialog" className="secondary-button" onClick={() => {
        setSent(false); setError(""); dialog.current?.showModal();
      }}>Feedback</button>
    </div>
    <dialog className="feedback-dialog" ref={dialog} aria-labelledby="feedback-heading" onClose={() => trigger.current?.focus()}>
      <form onSubmit={send}>
        <h2 id="feedback-heading">Send Feedback</h2>
        <div className="form-field"><label htmlFor="feedback-category">Category</label>
          <select id="feedback-category" name="category" defaultValue="" required>
            <option value="" disabled>Choose a category</option>
            {Object.entries(feedbackCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></div>
        <div className="form-field"><label htmlFor="feedback-message">Your note</label>
          <textarea id="feedback-message" name="message" rows={5} required maxLength={2000} aria-describedby="feedback-hint" />
          <p id="feedback-hint">Include what happened or what you would change. Leave out names, email addresses and other personal details.</p></div>
        {error && <p role="alert">{error}</p>}
        <div className="feedback-actions"><button className="primary-button" disabled={busy}>{busy ? "Sending…" : "Send feedback"}</button>
          <button className="secondary-button" type="button" onClick={() => dialog.current?.close()}>Close</button></div>
      </form>
    </dialog>
  </>;
}
