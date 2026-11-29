"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { lockControlPanelOwner, requireControlPanelOwner } from "../../../server/admin/owner";

/** Recheck operator authority under lock before changing a feedback item's triage status. */
export async function updateFeedbackStatus(form: FormData) {
  const owner = await requireControlPanelOwner();
  const id = z.cuid().parse(form.get("id"));
  const status = z.enum(["REVIEWED", "RESOLVED"]).parse(form.get("status"));
  await prisma.$transaction(async tx => {
    await lockControlPanelOwner(tx, owner);
    await tx.testerFeedback.updateMany({ where: { id }, data: { status } });
  });
  revalidatePath("/admin/feedback");
}
