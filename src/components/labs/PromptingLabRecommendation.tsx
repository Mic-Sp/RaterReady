"use client";

import { StatusBadge } from "@/app/components/status-badge";
import { WelcomeLabRecommendation } from "@/app/components/welcome-lab-recommendation";
import { promptingLabEntry } from "@/data/basicPromptingLab";
import { usePromptingLabRecommended } from "./prompting-lab-progress";

/** Render one shared status pill, with a destination when the welcome result supplies the entry. */
export function PromptingLabRecommendation({ userId, welcome = false }: { userId: string; welcome?: boolean }) {
  const recommended = usePromptingLabRecommended(userId);
  if (!recommended) return null;
  return welcome ? <WelcomeLabRecommendation {...promptingLabEntry} /> : <StatusBadge>Recommended</StatusBadge>;
}
