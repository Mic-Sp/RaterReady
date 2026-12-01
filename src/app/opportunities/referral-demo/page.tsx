import { SyntheticText } from "../../components/demo-badge";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "../../../server/auth/page-access";
import { prisma } from "../../../lib/prisma";
import { syntheticBody } from "../../../lib/synthetic-presentation";
import { getCandidateOpportunities } from "../../../server/opportunities/service";
import { AboutOpportunityLinks } from "../about-links";

/** A guessed referral URL repeats the gate; the Stage A preview never sends an application, referral token or personal data externally. */
export default async function ReferralDemoPage() {
  await requirePageRole("CANDIDATE");
  const view = await getCandidateOpportunities(prisma);
  const listing = view.listings.find((l) => l.code === "demo-permitted-personal-referral");
  if (view.unlocked && !listing) notFound();
  return <article className="page-card learning-page" aria-labelledby="referral-heading"><h1 id="referral-heading"><SyntheticText>{view.unlocked ? "DEMO - SYNTHETIC: Personal referral preview" : "Opportunity queue locked"}</SyntheticText></h1>
    {listing ? <>{Object.entries({ source: listing.sourceLabel, permission: listing.referralPermissionNote, disclosure: listing.referralDisclosure }).map(([key, note]) => note &&
      <p key={key}><SyntheticText>{syntheticBody(note) ?? note}</SyntheticText></p>)}
      <p>No live employer application, personal referral permission, paid referral benefit or preferential hiring is represented by this synthetic example.</p></>
      : <p>The queue opens after a passing exam result of 85% or higher and an active credential.</p>}
    <AboutOpportunityLinks /><Link href="/opportunities" className="inline-link">Return to opportunity queue</Link>
  </article>;
}
