import { SyntheticBlock } from "./demo-badge";
/** Shared visible boundary on both catalog and workspace; preview scores never imply credential eligibility. */
export function TechnicalPreviewNotice() {
  return <aside className="demo-notice preview-notice" aria-labelledby="technical-boundary-heading">
    <h2 id="technical-boundary-heading">Technical Preview · non-credentialing</h2>
    <p><SyntheticBlock>These exercises are optional and untimed. T1–T5 are RaterReady&apos;s internal Technical Preview competency identifiers, not an external industry standard, and do not grant a Technical credential or Generalist exam credit.</SyntheticBlock></p>
    <p>Scores are practice feedback. Review the supplied code and hand traces as text. This preview does not execute code or automatically grade written justifications.</p>
  </aside>;
}
