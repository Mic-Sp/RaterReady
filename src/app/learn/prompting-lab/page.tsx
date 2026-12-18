import type { Metadata } from "next";
import { SyntheticDisclosure } from "@/app/components/demo-badge";
import { BasicPromptingLab } from "@/components/labs/BasicPromptingLab";
import { promptingLabCopy, promptingLabEntry } from "@/data/basicPromptingLab";
import { requirePageRole } from "@/server/auth/page-access";

export const metadata: Metadata = { title: "Basic Prompting Lab | RaterReady" };

/** Authorize the candidate before rendering the static, ungraded prompting workspace. */
export default async function PromptingLabPage() {
  await requirePageRole("CANDIDATE");
  return <article className="page-card learning-page workflow-lab" aria-labelledby="prompting-lab-title">
    <header>
      <SyntheticDisclosure />
      <h1 id="prompting-lab-title">{promptingLabEntry.title}</h1>
      <p className="page-intro">{promptingLabCopy.introduction}</p>
      <p>{promptingLabCopy.instruction}</p>
    </header>
    <BasicPromptingLab />
  </article>;
}
