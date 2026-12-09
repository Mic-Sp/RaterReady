import { skillLabel } from "../../lib/skill-labels";
import { technicalPreviewCompetencies, type TechnicalPreviewCompetency } from "../../lib/technical-preview-content";

/** Native keyboard disclosure for the whole preview or the competency used in a workspace. */
export function TechnicalReference({ id, competencies = technicalPreviewCompetencies }: {
  id?: string;
  competencies?: readonly TechnicalPreviewCompetency[];
}) {
  return <details className="reference-panel" id={id}>
    <summary>Technical Preview Reference</summary>
    <ul>{competencies.map(({ code, title, habit }) => <li key={code}><strong>{skillLabel(code)} · {title}</strong><p>{habit}</p></li>)}</ul>
  </details>;
}
