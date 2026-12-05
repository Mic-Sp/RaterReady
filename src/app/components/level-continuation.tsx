import Link from "next/link";
import { learningLevels } from "../../lib/learning-content";
import type { LevelContinuation } from "../../lib/learning-progression";
import { advanceLearningLevel } from "../learning/actions";

/** Render a progression destination with an authorized mutation only for a verified level transition. */
export function LevelContinuationAction({ continuation, practiceLabel = "Continue practice" }: {
  continuation: LevelContinuation; practiceLabel?: string;
}) {
  switch (continuation.kind) {
    case "advance":
      return <form action={advanceLearningLevel}>
        <input type="hidden" name="level" value={continuation.level} />
        <button className="primary-button" type="submit">Continue to {learningLevels.find(({ code }) => code === continuation.nextLevel)!.title}</button>
      </form>;
    case "practice":
      return <Link className="primary-button button-link" href={`/practice/${continuation.scenarioId}`}>{practiceLabel}</Link>;
    case "lesson":
      return <Link className="primary-button button-link" href={`/learn/${continuation.competency}?level=${continuation.level}`}>Continue lessons</Link>;
    case "exam":
      return <Link className="primary-button button-link" href="/capstone">Check exam readiness</Link>;
    case "unavailable":
      return <Link className="primary-button button-link" href={`/practice?level=${continuation.level}`}>Browse practice</Link>;
  }
}
