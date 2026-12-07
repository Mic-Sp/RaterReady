import { prisma } from "../../../lib/prisma";
import { requirePageRole } from "../../../server/auth/page-access";
import { getReviewConsole } from "../../../server/review/service";
import { ReviewQueue } from "./review-queue";

/** Owner-only review index for both exam forms, with independent evaluation and finalized history. */
export default async function ReviewsPage() {
  await requirePageRole("ADMIN_REVIEWER");
  const { queue, history, metrics } = await getReviewConsole(prisma);
  return <article className="page-card learning-page">
    <h1>Generalist Qualification Exam reviews</h1>
    <ReviewQueue pending rows={queue} total={metrics.pendingDepth} />
    <ReviewQueue pending={false} rows={history} total={metrics.finalizedCount} />
  </article>;
}
