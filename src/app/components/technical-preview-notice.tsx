/** Shared visible boundary on both catalog and workspace; preview scores never imply credential eligibility. */
export function TechnicalPreviewNotice() {
  return <aside className="demo-notice preview-notice" aria-labelledby="technical-boundary-heading">
    <h2 id="technical-boundary-heading">Technical Preview · Non-Credentialing</h2>
    <p>These exercises are optional and untimed. They do not grant a Technical credential or Generalist exam credit.</p>
    <p>Scores are practice feedback. Review the supplied code and hand traces as text. Your justification receives coaching on the comparison, evidence, and deciding criterion. Written feedback carries no points.</p>
  </aside>;
}
