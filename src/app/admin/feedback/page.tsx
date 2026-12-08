import { headingTitle } from "../../../lib/heading-title";
import Link from "next/link";
import { FeedbackCategory, FeedbackStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { feedbackCategories, feedbackStatuses } from "../../../lib/feedback";
import { reviewTimestamp } from "../../../lib/review-presentation";
import { requireControlPanelOwner } from "../../../server/admin/owner";
import { ControlPanelPagination } from "../control-panel-pagination";
import { updateFeedbackStatus } from "./actions";

export const metadata = { title: "Tester Feedback | RaterReady" };

/** Owner-only, paginated triage. Notification links select one item regardless of its queue position. */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireControlPanelOwner();
  const query = await searchParams;
  const category = z.enum(FeedbackCategory).safeParse(query.category).data;
  const status = z.enum(FeedbackStatus).safeParse(query.status).data;
  const id = z.cuid().safeParse(query.item).data;
  const where = { category, status, id };
  const count = await prisma.testerFeedback.count({ where });
  const pages = Math.max(1, Math.ceil(count / 25));
  const page = Math.min(pages, z.coerce.number().int().positive().safeParse(query.page).data ?? 1);
  const items = await prisma.testerFeedback.findMany({ where, take: 25, skip: (page - 1) * 25,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], omit: { userId: true } });
  return <article className="page-card learning-page reviewer-layout">
    <h1>Tester Feedback</h1>
    <form className="control-panel-filters" action="/admin/feedback">
      <div className="form-field"><label htmlFor="status">Status</label><select id="status" name="status" defaultValue={status ?? ""}>
        <option value="">All statuses</option>{Object.entries(feedbackStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></div>
      <div className="form-field"><label htmlFor="category">Category</label><select id="category" name="category" defaultValue={category ?? ""}>
        <option value="">All categories</option>{Object.entries(feedbackCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></div>
      <button className="primary-button">Filter feedback</button>
    </form>
    {id && <Link href="/admin/feedback" className="inline-link">View all feedback</Link>}
    {!items.length && <p>No feedback matches this view.</p>}
    {items.map(item => <section key={item.id} className="directory-card" aria-labelledby={item.id}>
      <h2 id={item.id}>{headingTitle(feedbackCategories[item.category])} · {headingTitle(feedbackStatuses[item.status])}</h2>
      <p>{reviewTimestamp(item.createdAt.toISOString())} · {item.path}{item.browser && ` · ${item.browser}`}</p>
      <p className="feedback-note">{item.message}</p>
      <form action={updateFeedbackStatus} className="feedback-actions">
        <input type="hidden" name="id" value={item.id} />
        {(["REVIEWED", "RESOLVED"] as const).filter(s => s !== item.status).map(s =>
          <button className="secondary-button" key={s} name="status" value={s}>Mark {feedbackStatuses[s].toLowerCase()}</button>)}
      </form>
    </section>)}
    <ControlPanelPagination path="/admin/feedback" params={{ status: status ?? "", category: category ?? "" }} page={page} pages={pages} />
  </article>;
}
