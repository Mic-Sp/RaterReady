import Link from "next/link";
import { rationaleExamples } from "../../lib/rationale-examples";
import { SyntheticDisclosure } from "../components/demo-badge";

/** Show annotated synthetic rationales and link to optional drills without changing lesson completion. */
export function RationaleAnatomy() {
  return <section className="learning-section lesson-example" aria-labelledby="rationale-anatomy-heading">
    <div className="learning-section-title">
      <h2 id="rationale-anatomy-heading">Anatomy of a Passing Rationale</h2>
      <SyntheticDisclosure />
    </div>
    <p>In rubric-based AI evaluation, a reviewer needs enough evidence to reproduce your judgment. Check both replies, including required details, format rules, and anything the prompt forbids.</p>
    {rationaleExamples.map((example) => <article className="learning-section" key={example.title}>
      <h3>{example.title}</h3>
      <p><strong>Task.</strong> {example.task}</p>
      <p><strong>Source.</strong> {example.source}</p>
      <p><strong>Rationale target.</strong> {example.min}–{example.max} sentences.</p>
      <div className="lesson-response-grid">
        <section><h4>Response A · Simulated</h4><p>{example.responseA}</p></section>
        <section><h4>Response B · Simulated</h4><p>{example.responseB}</p></section>
      </div>
      <div className="lesson-response-grid">
        <section>
          <h4>Passing (Comprehensive)</h4>
          <ol>{example.passing.map(({ text, note }) => <li key={text}><p>{text}</p><small>{note}</small></li>)}</ol>
        </section>
        <section>
          <h4>Failing (Surface-Level)</h4>
          <p>{example.failing}</p>
          <p className="field-hint">{example.missing}</p>
        </section>
      </div>
    </article>)}
    <Link href="/practice?domain=mechanical" className="secondary-button button-link">Practice Mechanical Traps</Link>
  </section>;
}
