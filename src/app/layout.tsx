import { prisma } from "../lib/prisma";
import { RaterReadyMark } from "@/components/raterreadymark";
import { independenceDisclaimer } from "../lib/site-copy";
import { AccountBanner } from "./components/account-banner";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { optionalPageIdentity } from "../server/auth/page-access";
import { publicRegistrationAllowed } from "../server/auth/registration-policy";
import { AuthenticatedNavigation } from "./components/authenticated-navigation";
import { LearningActivity } from "./components/learning-activity";
import { FeedbackWidget } from "./components/feedback-widget";
import { themeBootstrap } from "./components/theme-preference";
import { SiteHeader } from "./components/site-header";
import { ThemeSwitcher } from "./components/theme-switcher";
import { ProductWalkthrough } from "./components/product-walkthrough";
import { PublicAccountLink } from "./components/public-account-link";
import { TourProvider, TourTrigger } from "./components/tour/provider";
import { TourOverlay } from "./components/tour/overlay";
import "./globals.css";

export const metadata: Metadata = { title: "RaterReady", description: "Independent AI evaluation training in early access, with labeled synthetic demonstrations.", robots: { index: false, follow: false } };

/** Render the shared shell using verified identity; every protected page keeps its own authorization guard. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await optionalPageIdentity();
  const delivery = user?.role === "CANDIDATE" && !user.isSyntheticFixture && !user.emailVerifiedAt
    ? await prisma.auditEvent.findFirst({ where: { targetType: "User", targetId: user.id,
        action: { in: ["AUTH_EMAIL_DISPATCHED", "AUTH_EMAIL_DELIVERY_FAILED"] }, metadataJson: { path: ["purpose"], equals: "EMAIL_VERIFICATION" } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { action: true } }) : null;
  const [activeExam, workflowLab] = user?.role === "CANDIDATE" ? await Promise.all([
    prisma.assessmentAttempt.findFirst({
      where: { candidateId: user.id, mode: "CAPSTONE", status: "IN_PROGRESS", expiresAt: { gt: new Date() } }, select: { id: true },
    }),
    prisma.candidateProfile.findUnique({
      where: { userId: user.id }, select: { workflowLabRecommended: true, workflowLabProgress: true },
    }),
  ]) : [null, null];
  const tourEligible = user?.role === "CANDIDATE" && !activeExam;
  const operator = user?.role === "ADMIN_REVIEWER";
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body>
        <TourProvider>
          <a href="#main-content" className="skip-link">Skip to main content</a>
          <div className={`site-frame${user ? ` authenticated-shell ${operator ? "operator-shell" : "learner-shell"}` : ""}`}>
            <SiteHeader>
              <div className={user ? "navigation-chrome" : "navigation-chrome public-navigation-chrome"}>
                <div className="brand-lockup">
                  <div className="brand-identity">
                    <Link prefetch={user ? false : null} href="/" className="brand gap-3">
                      <RaterReadyMark />
                      <span>
                        RaterReady{" "}
                        <small className="brand-tagline">RLHF Training Simulator</small>
                      </span>
                    </Link>
                    {!user && <span className="role-badge">Closed Alpha</span>}
                  </div>
                  {operator && <span className="operator-mode">Operator Console</span>}
                  <div className="header-tools">
                    <ThemeSwitcher />
                    <ProductWalkthrough />
                    {tourEligible && <TourTrigger />}
                    {!user && <PublicAccountLink enrollmentOpen={publicRegistrationAllowed()} />}
                  </div>
                </div>
                {user && <AuthenticatedNavigation user={user} workflowLab={workflowLab && {
                  recommended: workflowLab.workflowLabRecommended,
                  savedProgress: workflowLab.workflowLabProgress,
                }} />}
              </div>
            </SiteHeader>
            <div className="app-shell">
              <AccountBanner user={user} delivery={delivery?.action} />
              <main id="main-content" tabIndex={-1}>{children}</main>
              {user?.role === "CANDIDATE" && <LearningActivity />}
              {user?.role === "CANDIDATE" && !activeExam && <FeedbackWidget />}
              <footer className="site-footer">
                {user?.role === "CANDIDATE" && <p className="site-footer-disclaimer">{independenceDisclaimer}</p>}
                <p>{operator ? "RaterReady · Reviewer operations" : "RaterReady · Free, independent AI evaluation training"}</p>
              </footer>
            </div>
          </div>
          {tourEligible && <TourOverlay />}
        </TourProvider>
      </body>
    </html>
  );
}
