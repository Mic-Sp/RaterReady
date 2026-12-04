const steps = [
  "Practice on Calibration Scenarios",
  "Pass the Timed 85%+ Qualification Exam",
  "Earn Verified AI Rater Credentials",
];

/** Show the RaterReady credential path in a keyboard-accessible disclosure that starts open. */
export function WorkflowBanner() {
  return <details className="workflow-banner" open>
    <summary>Path to a RaterReady credential</summary>
    <ol role="list">
      {steps.map((step, index) => <li key={step}>
        <span className="workflow-step-number" aria-hidden="true">{index + 1}</span>
        <span>{step}</span>
      </li>)}
    </ol>
    <p>Credentials are issued after owner review confirms a passing score.</p>
  </details>;
}
