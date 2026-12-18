import { Children, memo } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { IconHeading } from "./icon-badge";
import { SyntheticBlock, SyntheticText } from "./demo-badge";
import { syntheticBody } from "../../lib/synthetic-presentation";

/** The header owns the disclosure. Remove the fixture's presentation-only prefix without trimming code. */
function responseBody(text: string, technical: boolean) {
  return syntheticBody(text) ?? (technical ? text.replace(/^\/\/ DEMO - SYNTHETIC: simulated AI code\/text output\r?\n/, "") : text);
}

// Keep generated headings below the named response regions. Model links and images
// remain inert so reading an answer never initiates a request to a model-supplied URL.
const components: Components = {
  h1: ({ children }) => <h3>{children}</h3>,
  h2: ({ children }) => <h4>{children}</h4>,
  h3: ({ children }) => <h5>{children}</h5>,
  h4: ({ children }) => <h6>{children}</h6>,
  h5: ({ children }) => <h6>{children}</h6>,
  a: ({ children }) => <span>{children}</span>,
  img: ({ alt }) => <span>{alt}</span>,
  table: ({ children }) => <div className="response-table" role="region" aria-label="Response table" tabIndex={0}>
    <table>{children}</table>
  </div>,
  pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
};

// Avoid parsing both responses again on every draft keystroke or timer tick.
const MarkdownResponse = memo(function MarkdownResponse({ content, disclosedAbove }: { content: string; disclosedAbove: boolean }) {
  return <div className="response-copy response-markdown">
    <Markdown remarkPlugins={[remarkGfm]} components={{
      ...components,
      p: ({ children }) => <p>{Children.map(children, child => typeof child === "string"
        ? <SyntheticText disclosedAbove={disclosedAbove}>{child}</SyntheticText> : child)}</p>,
    }}>{content}</Markdown>
  </div>;
});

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
            : <MarkdownResponse content={content} disclosedAbove={disclosedAbove} />}
        </div>
      </section>;
    })}
  </div>;
}
