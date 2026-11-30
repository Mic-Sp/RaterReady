"use client";

import { useState } from "react";

/** Copy the public credential code and announce the result without moving focus. */
export function VerificationCode({ code }: { code: string }) {
  const [message, setMessage] = useState("");

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Verification code copied.");
    } catch {
      setMessage("Clipboard unavailable. Select the verification code to copy it manually.");
    }
  }

  return <div>
    <p className="certificate-label">Verification code</p>
    <div className="certificate-code">
      <code>{code}</code>
      <button className="secondary-button" type="button" onClick={copyCode}>Copy code</button>
    </div>
    <p className="credential-copy-status" role="status">{message}</p>
  </div>;
}
