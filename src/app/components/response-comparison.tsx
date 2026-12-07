import { IconHeading } from "./icon-badge";
import { SyntheticBlock, SyntheticText } from "./demo-badge";
import { syntheticBody } from "../../lib/synthetic-presentation";

/** The header owns the disclosure. Remove the fixture's presentation-only prefix without trimming code. */
function responseBody(text: string, technical: boolean) {
  return syntheticBody(text) ?? (technical ? text.replace(/^\/\/ DEMO - SYNTHETIC: simulated AI code\/text output\r?\n/, "") : text);
}

/** Shared named A/B regions preserve identical reading order and synthetic labels at desktop/mobile widths. Code is escaped text. */
export function ResponseComparison({ responseA, responseB, technical = false, idPrefix = "response", disclosedAbove = false }: {
  responseA: string; responseB: string; technical?: boolean; idPrefix?: string; disclosedAbove?: boolean;
}) {
  return <div className="practice-columns" role="group" aria-label="Response comparison">
    {(["A", "B"] as const).map((label) => {
      const content = responseBody(label === "A" ? responseA : responseB, technical);
      return <section key={label} className="workspace-card response-panel" data-workspace-section={`response-${label.toLowerCase()}`} aria-labelledby={`${idPrefix}-${label.toLowerCase()}-heading`}>
        <header className="workspace-card-header">
          <IconHeading as="h2" id={`${idPrefix}-${label.toLowerCase()}-heading`} icon="response" tone="slate">Response {label}</IconHeading>
          <p className="simulation-label"><SyntheticBlock disclosedAbove={disclosedAbove}>Simulated AI output</SyntheticBlock></p>
        </header>
        <div className="workspace-card-content">
          {technical ? <pre className="response-copy code-response"><code>{content}</code></pre>
            : <p className="response-copy"><SyntheticText disclosedAbove={disclosedAbove}>{content}</SyntheticText></p>}
        </div>
      </section>;
    })}
  </div>;
}
