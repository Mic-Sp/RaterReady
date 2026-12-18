import { RationaleAnatomy } from "./rationale-anatomy";
import { headingTitle } from "../../lib/heading-title";
import { skillLabel } from "../../lib/skill-labels";
import { IconHeading, competencyIcon } from "../components/icon-badge";
import { legacyWorkedComparisonJudgments } from "../../lib/curriculum";
import { WorkedComparisonCheck } from "./worked-comparison-check";
import Link from "next/link";
import type { getCurriculumLessons } from "../../server/learning/service";
import { learningLevels } from "../../lib/learning-content";
import { generalistPracticeCompetencies } from "../../lib/generalist-competencies";
import { catalogHeading } from "../../lib/catalog-presentation";
import { DemoBadge, SyntheticBlock, SyntheticText } from "../components/demo-badge";
import { EvaluationReference } from "../components/evaluation-reference";
import { learningIndependenceNote } from "../components/reading-status";
import { markLessonComplete } from "../learning/actions";
import type { ReactNode } from "react";

type Lesson = Awaited<ReturnType<typeof getCurriculumLessons>>[number];

/** Render public instruction and saved reading progress. The optional self-check sends no answer and never gates completion. */
export function LessonReader({ lesson, lessons, completed, completedCount, relatedScenarios = [], recommendation }: {
  lesson: Lesson; lessons: Lesson[]; completed: boolean; completedCount: number;
  relatedScenarios?: { id: string; title: string; difficulty: string }[];
  recommendation?: ReactNode;
}) {
  const index = lessons.findIndex((item) => item.competency === lesson.competency);
  const previous = lessons[index - 1];
  const next = lessons[index + 1];
  const level = learningLevels.find((item) => item.code === lesson.level)!;
  const example = lesson.example;
  const judgment = example.judgment ?? legacyWorkedComparisonJudgments[lesson.level][lesson.competency];
  const [primarySkill, ...otherSkills] = lesson.relatedPractice;
  const catalog = `/learn?level=${lesson.level}`;

  return <article className="page-card learning-page lesson-reader" aria-labelledby="lesson-heading">
    <header className="lesson-mini-header">
      <p><strong>Lesson {index + 1} of {lessons.length}</strong> · {level.title}</p>
      <div className="lesson-mini-progress">
        <p>{completedCount} of {lessons.length} complete</p>
        <progress max={lessons.length} value={completedCount} aria-label="Lessons completed at this level" />
      </div>
    </header>
    <IconHeading id="lesson-heading" icon={competencyIcon([primarySkill])}>{headingTitle(lesson.title)}</IconHeading>
    <p className="page-intro">{lesson.summary}</p>
    {recommendation}
    <section className="learning-section" aria-labelledby="objectives-heading">
      <h2 id="objectives-heading">Learning Objectives</h2>
      <ul>{lesson.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
    </section>

    <section className="learning-section lesson-example" aria-labelledby="worked-example-heading" data-worked-example data-tour="lesson-comparison">
      <div className="learning-section-title"><h2 id="worked-example-heading">Worked Comparison</h2></div>
      <p><SyntheticBlock>A fictional task with example responses. Follow how the rubric and evidence support the comparison.</SyntheticBlock></p>
      <h3>Task</h3><p>{example.task}</p><h3>Rubric</h3><p>{example.rubric}</p><h3>Supplied Source Evidence</h3><p>{example.source}</p>
      <div className="lesson-response-grid">
        <section aria-labelledby="example-response-a"><h3 id="example-response-a">Response A · Simulated</h3><p>{example.responseA}</p></section>
        <section aria-labelledby="example-response-b"><h3 id="example-response-b">Response B · Simulated</h3><p>{example.responseB}</p></section>
      </div>
      <WorkedComparisonCheck key={`${lesson.level}-${lesson.competency}`} judgment={judgment} reasoning={example.reasoning} />
    </section>
    {lesson.competency === "G5" && lesson.level !== "ADVANCED" && <RationaleAnatomy />}
    <section className="learning-section" aria-labelledby="takeaways-heading">
      <h2 id="takeaways-heading">Key Takeaways</h2>
      <ul>{lesson.takeaways.map((takeaway) => <li key={takeaway}>{takeaway}</li>)}</ul>
    </section>
    <details className="reference-panel lesson-background">
      <summary>Background</summary>
      {lesson.sections.map((section, sectionIndex) => <section className="learning-section" key={section.heading} aria-labelledby={`instruction-${sectionIndex}`}>
        <h2 id={`instruction-${sectionIndex}`}>{headingTitle(section.heading)}</h2>
        {/* Existing lesson records can still contain the original taxonomy note. */}
        {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph.replace(" or treat an internal G1–G6 identifier as an external standard", "")}</p>)}
      </section>)}
    </details>
    <section className="learning-section" aria-labelledby="self-check-heading">
      <h2 id="self-check-heading">Optional Quick Self-Check</h2>
      <p>Think it through, then reveal the explanation whenever you’re ready.</p>
      <p>{lesson.selfCheck.question}</p>
      <details className="reference-panel"><summary>Reveal self-check explanation</summary><p>{lesson.selfCheck.answer}</p></details>
    </section>

    <section className="learning-section" aria-labelledby="completion-heading">
      <h2 id="completion-heading">Your Reading Progress</h2>
      <p>Marking a lesson complete tracks your reading progress. It doesn’t affect your exam score.</p>
      {completed && <p className="lesson-marked"><span aria-hidden="true">✓ </span>Completed</p>}
      <div className="lesson-action-bar">
        {!completed && <form action={markLessonComplete}>
          <input type="hidden" name="level" value={lesson.level} /><input type="hidden" name="competency" value={lesson.competency} />
          <button type="submit" className="primary-button">
            Complete &amp; continue <span aria-hidden="true">→</span>
          </button>
        </form>}
        {next && <Link href={`/learn/${next.competency}?level=${lesson.level}`} className={`${completed ? "primary-button" : "secondary-button"} button-link`}>
          {completed ? "Next lesson" : "Skip to next lesson"} <span aria-hidden="true">→</span>
        </Link>}
        {!next && completed && <Link prefetch={false} href="/dashboard" className="primary-button button-link">Return to Dashboard</Link>}
      </div>
      {previous && <Link href={`/learn/${previous.competency}?level=${lesson.level}`} className="inline-link">Previous lesson: {previous.title}</Link>}
    </section>
    <section className="learning-section lesson-practice-card" aria-labelledby="related-practice-heading">
      <div className="learning-section-title"><h2 id="related-practice-heading">Related Generalist Practice</h2><DemoBadge /></div>
      <p>Try {generalistPracticeCompetencies[primarySkill].toLowerCase()} in an exercise you can repeat at your own pace.</p>
      <Link href={`/practice?competency=${primarySkill}&level=${lesson.level}`} className="secondary-button button-link">Practice {skillLabel(primarySkill)}</Link>
      {otherSkills.length > 0 && <ul>{otherSkills.map((code) => <li key={code}><Link href={`/practice?competency=${code}&level=${lesson.level}`} className="inline-link">Practice {skillLabel(code)} · {generalistPracticeCompetencies[code]}</Link></li>)}</ul>}
      {relatedScenarios.length > 0 && <ul>{relatedScenarios.map((scenario) => <li key={scenario.id}>
        <Link href={`/practice/${scenario.id}`} className="inline-link">Open practice: <SyntheticText rebrand>{catalogHeading(scenario.title)}</SyntheticText> · {learningLevels.find((item) => item.code === scenario.difficulty)?.title}</Link>
      </li>)}</ul>}
    </section>

    <footer className="lesson-footer">
      <details className="reference-panel">
        <summary>Lesson navigation and reference</summary>
        <nav className="learning-section" aria-label="Lessons in this level">
          <h2>Lessons in {level.title}</h2>
          <ol>{lessons.map((item) => <li key={item.competency}>
            <Link href={`/learn/${item.competency}?level=${lesson.level}`} aria-current={item.competency === lesson.competency ? "page" : undefined}>{item.title}</Link>
          </li>)}</ol>
          <Link href={catalog} className="inline-link">All {level.title} lessons</Link>
        </nav>
        <nav className="learning-section" aria-labelledby="lesson-levels-heading">
          <h2 id="lesson-levels-heading">View This Lesson at Any Level</h2>
          <p>Browsing keeps your selected level unchanged.</p>
          <ul>{learningLevels.map((item) => <li key={item.code}><Link href={`/learn/${lesson.competency}?level=${item.code}`}>{item.title}</Link></li>)}</ul>
        </nav>
        <EvaluationReference />
      </details>
      <p className="learning-independence-note">{learningIndependenceNote}</p>
      {(next || !completed) && <Link prefetch={false} href="/dashboard" className="inline-link">Return to Dashboard</Link>}
    </footer>
  </article>;
}
