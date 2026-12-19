"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { PASSWORD_GUIDANCE } from "../../lib/registration";
import { changePassword, setPassword, signOutOtherSessions, updateDisplayName } from "./actions";

type ActionState = Awaited<ReturnType<typeof updateDisplayName>>;
const initial: ActionState = { message: "" };

function SettingsMessage({ state, id }: { state: ActionState; id?: string }) {
  return <p id={id} role={state.error ? "alert" : "status"} className={state.error ? "field-error" : undefined}>{state.message}</p>;
}

/** Keep unsaved name input editable and announce the result of the guarded action. */
export function DisplayNameForm({ name }: { name: string }) {
  const [state, submit, pending] = useActionState(updateDisplayName, initial, "/account");
  const [displayName, setDisplayName] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => {
    if (state.field === "displayName") input.current?.focus();
  }, [state]);
  return <form action={submit} aria-label="Update display name" aria-busy={pending}>
    <div className="form-field">
      <label htmlFor={id}>Display name</label>
      <p className="field-hint" id={`${id}-hint`}>A nickname is welcome. Use up to 60 characters.</p>
      <input ref={input} id={id} name="displayName" autoComplete="nickname" value={displayName}
        onChange={event => setDisplayName(event.target.value)} required maxLength={60} readOnly={pending}
        aria-invalid={state.field === "displayName"} aria-describedby={`${id}-hint${state.field ? ` ${id}-message` : ""}`} />
    </div>
    <button className="secondary-button" type="submit" disabled={pending}>Save display name</button>
    <SettingsMessage state={state} id={`${id}-message`} />
  </form>;
}

function PasswordVisibilityToggle({ inputId, label, visible, disabled, toggle }: {
  inputId: string; label: "current password" | "new password"; visible: boolean; disabled: boolean; toggle: () => void;
}) {
  return <button type="button" className="visibility-button" aria-label={`${visible ? "Hide" : "Show"} ${label}`}
    aria-controls={inputId} aria-pressed={visible} disabled={disabled} onClick={toggle}>
    {visible ? "Hide" : "Show"}
  </button>;
}

/** Ask for the current password only for password-enabled accounts. No secret is echoed in action state. */
export function PasswordSettingsForm({ hasPassword }: { hasPassword: boolean }) {
  const [state, submit, pending] = useActionState(hasPassword ? changePassword : setPassword, initial, "/account");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const current = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const id = useId();
  const messageId = `${id}-message`;
  const label = hasPassword ? "Change Password" : "Set Password";
  useEffect(() => {
    if (state.field === "currentPassword") current.current?.focus();
    if (state.field === "password") password.current?.focus();
    if (state.field === "confirmNewPassword") confirmation.current?.focus();
  }, [state]);
  return <form action={submit} aria-label={label} aria-busy={pending} onSubmit={() => {
    setShowCurrent(false);
    setShowNew(false);
  }}>
    <h3>{label}</h3>
    {hasPassword && <div className="form-field">
      <label htmlFor={`${id}-current`}>Current password</label>
      <div className="password-control">
        <input id={`${id}-current`} ref={current} name="currentPassword" type={showCurrent ? "text" : "password"} autoComplete="current-password"
          autoCapitalize="none" spellCheck={false} required maxLength={128} readOnly={pending} aria-invalid={state.field === "currentPassword"}
          aria-describedby={state.field === "currentPassword" ? messageId : undefined} />
        <PasswordVisibilityToggle inputId={`${id}-current`} label="current password" visible={showCurrent} disabled={pending}
          toggle={() => setShowCurrent(visible => !visible)} />
      </div>
      {state.field === "currentPassword" && <SettingsMessage state={state} id={messageId} />}
    </div>}
    <div className="form-field">
      <label htmlFor={`${id}-new`}>New password</label>
      <p className="field-hint" id={`${id}-hint`}>{PASSWORD_GUIDANCE}</p>
      <div className="password-control">
        <input id={`${id}-new`} ref={password} name={hasPassword ? "newPassword" : "password"} type={showNew ? "text" : "password"} autoComplete="new-password"
          autoCapitalize="none" spellCheck={false} required minLength={8} maxLength={128} readOnly={pending} aria-invalid={state.field === "password"}
          aria-describedby={`${id}-hint${state.field === "password" ? ` ${messageId}` : ""}`} />
        <PasswordVisibilityToggle inputId={`${id}-new`} label="new password" visible={showNew} disabled={pending}
          toggle={() => setShowNew(visible => !visible)} />
      </div>
      {state.field === "password" && <SettingsMessage state={state} id={messageId} />}
    </div>
    {hasPassword && <div className="form-field">
      <label htmlFor={`${id}-confirm`}>Confirm new password</label>
      <input ref={confirmation} id={`${id}-confirm`} name="confirmNewPassword" type="password" autoComplete="new-password"
        autoCapitalize="none" spellCheck={false} required maxLength={128} readOnly={pending}
        aria-invalid={state.field === "confirmNewPassword"} aria-describedby={state.field === "confirmNewPassword" ? messageId : undefined} />
      {state.field === "confirmNewPassword" && <SettingsMessage state={state} id={messageId} />}
    </div>}
    <button className="secondary-button" type="submit" disabled={pending}>{label}</button>
    {!state.field && <SettingsMessage state={state} />}
  </form>;
}

/** Revoke other browsers from the current account without requesting a device inventory. */
export function OtherSessionsForm() {
  const [state, submit, pending] = useActionState(signOutOtherSessions, initial, "/account");
  return <form action={submit} aria-labelledby="other-sessions-heading" aria-busy={pending}>
    <h3 id="other-sessions-heading">Session Security</h3>
    <p>Sign out other browsers and devices. This browser stays signed in.</p>
    <button className="secondary-button" type="submit" disabled={pending}>Sign Out of Other Sessions</button>
    <SettingsMessage state={state} />
  </form>;
}
