"use client";

import { practiceDomains, type PracticeDomain } from "../../lib/practice-domains";
import { skillLabel } from "../../lib/skill-labels";
import { CompetencyTag } from "../components/icon-badge";

import Link from "next/link";
import type { LevelContinuation } from "../../lib/learning-progression";
import { useRef } from "react";
import { useSearchParams } from "next/navigation";
import type { Competency, LearningLevel } from "@prisma/client";
import { generalistCompetencyOrder, generalistPracticeCompetencies } from "../../lib/generalist-competencies";
import { LearningCard } from "../components/learning-card";
import { LevelContinuationAction } from "../components/level-continuation";
import { StatusBadge } from "../components/status-badge";
import { practiceDifficulties, type PracticeCard } from "./catalog-guidance";

const statusTones = { New: "neutral", Practiced: "success", Retry: "pending" } as const;

/** Filter only the authorized catalog projection and keep the URL shareable without losing keyboard focus. */
export function PracticeCatalog({ cards, activeLevel, continuation }: {
  cards: PracticeCard[]; activeLevel: LearningLevel; continuation?: LevelContinuation;
}) {
  const params = useSearchParams();
  const competency = params.get("competency") ?? "";
  const level = params.get("level") || activeLevel;
  const domain = params.get("domain") ?? "";
  const firstFilter = useRef<HTMLSelectElement>(null);
  const matches = cards.filter((card) => (!competency || card.competencies.includes(competency as Competency))
    && ((!domain && !card.optional) || (domain && card.domains.includes(domain as PracticeDomain)))
    && ((domain && !params.has("level")) || level === "ALL" || card.difficulty === level));
  // Intentional browsing can change the list. Guidance still follows the learner's active level.
  const recommendation = matches.find((card) => !card.optional && card.status === "New" && card.difficulty === activeLevel);
  const completedPractice = !domain && !competency && (level === activeLevel || level === "ALL") && continuation;

  function changeFilter(name: "competency" | "level" | "domain", value: string) {
    // Merge changes against the current URL, even if the first selection has not re-rendered yet.
    const query = new URLSearchParams(window.location.search);
    if (value) query.set(name, value);
    else query.delete(name);
    window.history.replaceState(null, "", query.size ? `/practice?${query}` : "/practice");
  }

  return <>
    {(recommendation || completedPractice) && <section className="learner-section-card practice-recommendation" aria-labelledby="practice-recommendation-heading">
      <h2 id="practice-recommendation-heading">Recommended Next</h2>
      {recommendation ? <>
        <p className="field-hint">Your next unpracticed {practiceDifficulties[activeLevel]} scenario</p>
        <p><strong>{recommendation.title}</strong></p>
        <p>{recommendation.summary}</p>
        <Link href={`/practice/${recommendation.id}`} className="primary-button button-link">Open Recommended Scenario</Link>
      </> : completedPractice && <>
        <p>You submitted every {practiceDifficulties[activeLevel]} practice scenario.</p>
        <LevelContinuationAction continuation={completedPractice} />
      </>}
    </section>}
    <fieldset className="practice-filters" aria-describedby="practice-filter-hint">
      <legend className="sr-only">Filter Scenarios</legend>
      <div className="form-field">
        <label htmlFor="competency-filter">Competency</label>
        <select ref={firstFilter} id="competency-filter" name="competency" value={competency} onChange={(event) => changeFilter("competency", event.target.value)}>
          <option value="">All competencies</option>
          {generalistCompetencyOrder.map((code) => <option key={code} value={code}>{skillLabel(code)} · {generalistPracticeCompetencies[code]}</option>)}
        </select>
      </div>
      <div className="form-field">
        <label htmlFor="level-filter">Scenario Difficulty</label>
        <select id="level-filter" name="level" value={domain && !params.has("level") ? "ALL" : level} onChange={(event) => changeFilter("level", event.target.value)}>
          <option value="ALL">All levels</option>
          {(Object.keys(practiceDifficulties) as LearningLevel[]).map((difficulty) => (
            <option key={difficulty} value={difficulty}>{practiceDifficulties[difficulty]}</option>
          ))}
        </select>
      </div>
      <div className="form-field">
        <label htmlFor="domain-filter">Domain</label>
        <select id="domain-filter" value={domain} onChange={(event) => changeFilter("domain", event.target.value)}>
          <option value="">Core practice</option>
          {Object.entries(practiceDomains).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>
      {(domain || competency || level !== activeLevel) && <button type="button" className="text-button practice-clear" onClick={() => {
        firstFilter.current?.focus();
        window.history.replaceState(null, "", "/practice");
      }}>Clear Filters</button>}
    </fieldset>
    <p id="practice-filter-hint" className="field-hint">Changing a filter updates the list below.</p>
    <p className="field-hint" role="status">{matches.length
      ? `${matches.length} matching ${matches.length === 1 ? "scenario" : "scenarios"}`
      : "No scenarios match. Clear the filters or try a different combination."}</p>
    <ul className="practice-catalog learning-card-grid" role="list">{matches.map((card) => <li key={card.id}>
      <LearningCard headingId={`scenario-${card.id}`} title={card.title} href={`/practice/${card.id}`}
        metadata={<>
          <CompetencyTag codes={card.competencies}>{card.competencies.map(skillLabel).join(", ")} · {practiceDifficulties[card.difficulty]}</CompetencyTag>
          {domain && card.domains.map((tag) => <StatusBadge key={tag} tone="neutral">{practiceDomains[tag]}</StatusBadge>)}
          <StatusBadge tone={statusTones[card.status]}>{card.status}</StatusBadge>
        </>}
        summary={<p>{card.summary}</p>} />
    </li>)}</ul>
  </>;
}
