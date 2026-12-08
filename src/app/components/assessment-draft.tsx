"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { getSession } from "next-auth/react";
import { assessmentSessionDenied } from "../../lib/assessment-return";

/** Buffer only edits to this learner's assessment. Flush before navigation or authentication. */
export function useQuizDraftPersistence<T>(userId: string, assessmentId: string, closed: boolean, restore: (raw: unknown) => T | void) {
  const key = `raterready:draft:${encodeURIComponent(userId)}:${encodeURIComponent(assessmentId)}`;
  const [status, setStatus] = useState("");
  const pending = useRef<T | undefined>(undefined);
  const timeout = useRef(0);

  const flush = useCallback(() => {
    window.clearTimeout(timeout.current);
    if (pending.current === undefined) return true;
    try {
      localStorage.setItem(key, JSON.stringify(pending.current));
      pending.current = undefined;
      setStatus("Draft saved locally.");
      return true;
    } catch {
      setStatus("Browser storage is unavailable. Keep this tab open to preserve your answers.");
      return false;
    }
  }, [key]);

  const stage = useCallback((value: T) => {
    pending.current = value;
    window.clearTimeout(timeout.current);
    timeout.current = window.setTimeout(flush, 650);
  }, [flush]);

  const clear = useCallback(() => {
    window.clearTimeout(timeout.current);
    pending.current = undefined;
    try { localStorage.removeItem(key); setStatus(""); }
    catch { setStatus("Browser storage is unavailable."); }
  }, [key]);

  const readStorage = useEffectEvent(() => {
    if (closed) { clear(); return; }
    try {
      const saved = localStorage.getItem(key);
      if (saved !== null) {
        const replacement = restore(JSON.parse(saved));
        if (replacement !== undefined) {
          pending.current = replacement;
          flush();
        } else setStatus("Restored saved progress.");
      }
    } catch { setStatus("The browser draft could not be read. Your server-saved responses are shown."); }
  });
  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) readStorage(); });
    if (closed) return () => { mounted = false; };
    const onHidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      mounted = false;
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHidden);
      flush();
    };
  }, [key, closed, flush]);

  return { status, stage, flush, clear };
}

/** Re-read Auth.js to rotate a valid cookie. A different signed-in account cannot send this tab's answers. */
export function useAssessmentSession(userId: string, active: boolean, flush: () => void) {
  const [loginHref, setLoginHref] = useState("");
  const expired = useCallback(() => {
    flush();
    const { pathname, search, hash } = window.location;
    setLoginHref(`/login?redirectTo=${encodeURIComponent(pathname + search + hash)}`);
  }, [flush]);
  const checking = useRef<Promise<boolean> | null>(null);
  const refresh = useCallback(() => {
    if (!checking.current) {
      checking.current = getSession({ broadcast: false }).then(session => {
        if (session?.user?.id !== userId) { expired(); return false; }
        setLoginHref("");
        return true;
      }).catch(() => { expired(); return false; }).finally(() => { checking.current = null; });
    }
    return checking.current;
  }, [expired, userId]);

  const recover = useCallback(async (error: unknown) => {
    flush();
    if (error instanceof Error && error.message === assessmentSessionDenied) { expired(); return; }
    // Covers a revoked session between the proxy check and the action's database guard.
    await refresh();
  }, [expired, flush, refresh]);

  useEffect(() => {
    if (!active) return;
    const check = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [active, refresh]);
  return { loginHref, refresh, recover, expired };
}

/** Keep the form mounted during reauthentication and explain where the recoverable copy lives. */
export function AssessmentDraftStatus({ status, loginHref }: { status: string; loginHref: string }) {
  return <div aria-live="polite">
    {loginHref ? <p className="form-error">{status === "Draft saved locally." || status === "Restored saved progress."
      ? "Your session timed out. Your answers are saved in this browser."
      : "Your session needs to be renewed. Keep this tab open to preserve your answers."}{" "}
      <a className="inline-link" href={loginHref} target={status.includes("unavailable") ? "_blank" : undefined}>Sign back in with the same account to submit.</a></p>
      : status && <p className="field-hint">{status}</p>}
  </div>;
}
