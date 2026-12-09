"use client";

import { headingTitle } from "../../lib/heading-title";
import { skillLabel } from "../../lib/skill-labels";
import type { LearningLevel } from "@prisma/client";
import { useSearchParams } from "next/navigation";
import { catalogHeading } from "../../lib/catalog-presentation";
import { learningLevels } from "../../lib/learning-content";
import { technicalPreviewCompetencies, type TechnicalPreviewCompetency } from "../../lib/technical-preview-content";
import { CompetencyTag } from "../components/icon-badge";
import { LearningCard } from "../components/learning-card";

/** Filter the server-ordered public catalog, retaining the selection in the address and keyboard focus. */
export function TechnicalCatalog({ catalog }: { catalog: readonly {
  scenario: { id: string; title: string; difficulty: LearningLevel }; competency: TechnicalPreviewCompetency;
}[] }) {
  const requested = useSearchParams().get("competency");
  const selected = technicalPreviewCompetencies.find(({ code }) => code === requested)?.code ?? "";
  const matches = selected ? catalog.filter(({ competency }) => competency.code === selected) : catalog;

  return <>
    <div className="practice-filters">
      <div className="form-field">
        <label htmlFor="technical-competency-filter">Technical Competency</label>
        <select id="technical-competency-filter" value={selected} onChange={({ target: { value } }) => {
          const params = new URLSearchParams(value ? { competency: value } : {});
          window.history.replaceState(null, "", params.size ? `/technical-preview?${params}` : "/technical-preview");
        }}>
          <option value="">All competencies</option>
          {technicalPreviewCompetencies.map(({ code, title }) => <option key={code} value={code}>{skillLabel(code)} · {title}</option>)}
        </select>
      </div>
    </div>
    <p className="field-hint" role="status">{matches.length
      ? `${matches.length} matching ${matches.length === 1 ? "exercise" : "exercises"}`
      : "No Technical Preview exercises match this selection."}</p>
    <ul className="practice-catalog learning-card-grid" role="list">{matches.map(({ scenario, competency }) => <li key={scenario.id}>
      <LearningCard headingId={`technical-scenario-${scenario.id}`} title={headingTitle(catalogHeading(scenario.title))} href={`/technical-preview/${scenario.id}`}
        metadata={<CompetencyTag codes={[competency.code]}>{skillLabel(competency.code)} · {learningLevels.find((level) => level.code === scenario.difficulty)!.title}</CompetencyTag>}
        summary={<p>{competency.summary}</p>} />
    </li>)}</ul>
  </>;
}
