"use client";

import { useActionState, useId } from "react";

type ErasureState = { message: string };

/** First open the confirmation panel, then type the requested word and submit the deletion. */
export function AccountErasureForm({ action, target }: {
  action: (previous: ErasureState, form: FormData) => Promise<ErasureState>;
  target?: string;
}) {
  const [state, submit, pending] = useActionState(action, { message: "" });
  const confirmationId = useId();
  const label = target ? "Delete / erase account" : "Delete my account";
  return <details className="reference-panel">
    <summary>{label}</summary>
    <form action={submit} aria-label={label} aria-busy={pending}>
      {target && <input type="hidden" name="target" value={target} />}
      <p>This permanently ends account access, revokes shared credentials, and frees the email address for registration. Historical assessment and audit records may be retained.</p>
      <div className="form-field">
        <label htmlFor={confirmationId}>Type DELETE to confirm</label>
        <input id={confirmationId} name="confirmation" required maxLength={6} pattern="DELETE" autoComplete="off" spellCheck={false} />
      </div>
      <button type="submit" className="secondary-button" disabled={pending}>{pending ? "Erasing account…" : "Permanently delete account"}</button>
      <p role="status">{state.message}</p>
    </form>
  </details>;
}
