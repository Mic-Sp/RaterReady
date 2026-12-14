"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { ResearchEntry } from "../../server/research/search";
import type { ReaderBlock } from "../../server/research/reader";
import { verifyClaimsLabel } from "../../lib/assessment-presentation";
import { SyntheticBlock } from "./demo-badge";
import { IconBadge } from "./icon-badge";

const operators = {
  '"exact phrase"': "Keep a quotation or report title together in that order.",
  "site:.gov": "Limit results to government publishers to locate the issuing agency.",
  "site:.edu": "Find university research records and original datasets.",
  "-exclude": "Remove an unrelated term to narrow results to the evidence you need.",
  "intitle:": "Require a word in the page title to find a named release or study.",
} as const;

function badge(domain: string) {
  if (domain.endsWith(".gov")) return ".gov";
  if (domain.endsWith(".edu")) return ".edu";
  if (domain.endsWith(".org")) return ".org";
  return "Web";
}

function Reader({ entry, back }: { entry: ResearchEntry; back: () => void }) {
  const control = useRef<HTMLButtonElement>(null);
  const [article, setArticle] = useState<{ blocks: ReaderBlock[]; truncated: boolean } | null>(null);
  const [message, setMessage] = useState("Loading source…");
  useEffect(() => {
    control.current?.focus();
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/research/reader", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ link: entry.link }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
        if (res.status === 429) { setMessage("Research limit reached. Try again in 15 minutes."); return; }
        if (!res.ok) throw new Error();
        setArticle(await res.json());
        setMessage("");
      } catch {
        if (!controller.signal.aborted) setMessage("Preview unavailable. The publisher may restrict access, respond slowly, or offer this source in another format.");
      }
    }
    void load();
    return () => controller.abort();
  }, [entry.link]);
  return <section aria-label="Source preview">
    <button type="button" className="text-button" ref={control} onClick={back}>← Back to Results</button>
    <h3>{entry.title}</h3><p>{entry.domain}</p><p role="status">{message}</p>
    {article?.blocks.map((block, index) => block.kind === "heading" ? <h4 key={index}>{block.text}</h4> : <p key={index}>{block.text}</p>)}
    {article?.truncated && <p>End of preview excerpt.</p>}
  </section>;
}

const clevelandQuery = "Grover Cleveland's presidential terms";

/** In-tab research with native dialog focus management. An exam attempt enables metering and omits practice coaching. */
export function ResearchDrawer({ attemptId, disclosedAbove = false, clevelandShowcase = false }: { attemptId?: string; disclosedAbove?: boolean; clevelandShowcase?: boolean }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const operatorGuide = useRef<HTMLDetailsElement>(null);
  const [selected, setSelected] = useState<ResearchEntry | null>(null);
  const previewButton = useRef<HTMLButtonElement | null>(null);
  const [q, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ entries: ResearchEntry[]; offline: boolean } | null>(null);

  function insert(operator: keyof typeof operators) {
    const field = input.current!;
    const start = field.selectionStart ?? q.length;
    const end = field.selectionEnd ?? start;
    const selected = q.slice(start, end);
    const site = operator.startsWith("site:");
    let token: string = operator;
    let selectFrom = token.length;
    let selectLength = 0;
    if (!site) {
      const phrase = operator === '"exact phrase"';
      const placeholder = phrase ? "exact phrase" : operator === "-exclude" ? "exclude" : "word";
      const word = selected || placeholder;
      const prefix = phrase ? "" : operator === "-exclude" ? "-" : "intitle:";
      const quote = phrase || /\s/.test(word) ? '"' : "";
      token = prefix + quote + word + quote;
      selectFrom = prefix.length + quote.length;
      selectLength = word.length;
    }

    // A site filter supplements selected terms. Other operators wrap and reselect them.
    const before = q.slice(0, site ? end : start);
    const after = q.slice(end);
    const left = before && !/\s$/.test(before) ? before + " " : before;
    const right = after && !/^\s/.test(after) ? " " + after : after;
    const value = left + token + right;
    if (value.length > 300) { setError("Shorten the query before adding another operator."); return; }
    setError("");
    setQuery(value);
    field.focus();
    const offset = left.length + selectFrom;
    requestAnimationFrame(() => field.setSelectionRange(offset, offset + selectLength));
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (busy || !q.trim()) return;
    if (operatorGuide.current) operatorGuide.current.open = false;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const response = await fetch("/api/research", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q, attemptId }), signal: AbortSignal.timeout(12000) });
      if (response.ok) setResult(await response.json());
      else if (response.status === 429) setError("Search limit reached. Try again in 15 minutes.");
      else if (response.status === 404) setError("Research is closed for this exam attempt.");
      else if ([401, 403].includes(response.status)) setError("Sign in as a learner to search.");
      else setError("Search is temporarily unavailable. Try again.");
    } catch { setError("Search is temporarily unavailable. Try again."); }
    finally { setBusy(false); }
  }

  return <div className="research-tool">
    <button ref={trigger} className="secondary-button research-trigger" type="button" aria-haspopup="dialog" aria-controls={id}
      onClick={() => { dialog.current?.showModal(); input.current?.focus(); }}><IconBadge icon="evidence" /><span>{verifyClaimsLabel}</span></button>
    <dialog ref={dialog} onClose={() => { setSelected(null); trigger.current?.focus(); }} id={id} className="research-drawer" aria-labelledby={id + "-title"}>
      <header><h2 id={id + "-title"}>{verifyClaimsLabel}</h2>
        <button type="button" className="text-button" onClick={() => dialog.current?.close()}>Close Drawer</button></header>
      {selected && <Reader entry={selected} back={() => {
        setSelected(null);
        requestAnimationFrame(() => previewButton.current?.focus());
      }} />}
      <div hidden={Boolean(selected)}>
      <p className="demo-notice">Verify primary sources directly — never rely on Google AI summaries or answer boxes for factual verification.</p>
      <form onSubmit={search}>
        <p id={id + "-scope"} className="field-hint">Look up primary sources using public search terms. Submit your evaluation separately when you are ready.</p>
        {clevelandShowcase && !attemptId && <div>
          <button type="button" className="secondary-button research-chip" onClick={() => {
            setQuery(clevelandQuery);
            setError("");
            input.current?.focus();
          }}>Sample Query: {clevelandQuery}</button>
        </div>}
        <label htmlFor={id + "-query"}>Web Search Terms</label>
        <input ref={input} id={id + "-query"} type="text" maxLength={300} required autoComplete="off"
          value={q} onChange={(event) => setQuery(event.target.value)} aria-describedby={id + "-scope"} />
        {!attemptId &&
          <div role="group" aria-label="Insert a search operator" className="flex flex-wrap gap-1.5">
            {(Object.keys(operators) as (keyof typeof operators)[]).map((op) =>
              <button key={op} type="button" className="secondary-button research-chip" onClick={() => insert(op)}>{op}</button>)}
          </div>
        }
        <button type="submit" className="primary-button" disabled={busy || !q.trim()}>Search for Verification Sources</button>
        {!attemptId &&
          <details ref={operatorGuide}><summary>How to Use Search Operators</summary>
            <dl>{Object.entries(operators).map(([op, hint]) => <div key={op}><dt><code>{op}</code></dt><dd>{hint}</dd></div>)}</dl>
          </details>
        }
      </form>
      <p role="status">{busy ? "Searching…" : error || (result ? result.entries.length ? `${result.entries.length} ${result.entries.length === 1 ? "result" : "results"}` : "No organic results found." : "")}</p>
      {result?.offline && <p><SyntheticBlock disclosedAbove={disclosedAbove}>Offline search examples. Searching a sample of two publisher records.</SyntheticBlock></p>}
      {result && <ol className="research-results">{result.entries.map((entry) => <li key={entry.link}>
        <span className="competency-tag">{badge(entry.domain)}</span> <span>{entry.domain}</span>
        <h3>{entry.title}</h3><p>{entry.date ?? "Date unavailable"}</p><p>{entry.snippet}</p>
        <button type="button" className="secondary-button" onClick={event => {
          previewButton.current = event.currentTarget;
          setSelected(entry);
        }}>Preview Source</button>
        {result.offline ? <small>{entry.link}</small> :
          <a className="inline-link" href={entry.link} target="_blank" rel="noopener noreferrer">Open {entry.title} in a new tab</a>}
      </li>)}</ol>}
      </div>
    </dialog>
  </div>;
}
