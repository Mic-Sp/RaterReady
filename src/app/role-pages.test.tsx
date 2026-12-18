import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthorizationError } from "../server/auth/guards";
import HomePage from "./page";
import SignInPage from "./login/page";
import CandidateDashboardPage from "./dashboard/page";
import AdminConsolePage from "./admin/page";
import { submitSignOut } from "./actions/session";
import { AuthenticatedNavigation } from "./components/authenticated-navigation";
import type { AuthIdentity } from "../server/auth/accounts";
import RootLayout from "./layout";
import RegistrationPage from "./register/page";
import { REGISTRATION_SIGN_IN_NOTICE } from "./login/form-state";

const mocks = vi.hoisted(() => ({ requireSession: vi.fn(), requireCandidate: vi.fn(), requireAdmin: vi.fn(), signOut: vi.fn(), redirect: vi.fn(), notFound: vi.fn(), usePathname: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/auth", () => mocks);
vi.mock("../lib/prisma", () => ({
  prisma: {
    auditEvent: { findFirst: async () => null },
    assessmentAttempt: { findFirst: async () => null },
    candidateProfile: { findUnique: async () => ({ workflowLabRecommended: true, workflowLabProgress: "NOT_STARTED" }) },
    practiceDraft: { findFirst: async () => null },
  },
}));
vi.mock("../server/learning/service", async (original) => ({
  ...await original<typeof import("../server/learning/service")>(),
  getLearningSnapshot: async () => ({ onboardingCompletedAt: new Date() }),
}));
vi.mock("../server/learning/progression", () => ({ getLevelContinuation: async () => ({ kind: "unavailable", level: "FOUNDATIONS" }) }));
vi.mock("../server/capstone/service", () => ({ getCapstoneReadiness: async () => ({ latestFinalized: null }) }));
vi.mock("../server/credentials/service", () => ({ listCandidateCredentials: async () => [], listAdminCredentials: async () => [] }));
vi.mock("../server/opportunities/service", () => ({ getCandidateOpportunities: async () => ({ unlocked: false, listings: [] }) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: mocks.notFound, usePathname: mocks.usePathname, useSearchParams: () => new URLSearchParams() }));
vi.mock("./login/google-action", () => ({ startGoogleSignIn: vi.fn() }));
vi.mock("./login/sign-in-form", () => ({ SignInForm: () => <form aria-label="Sign in to RaterReady" /> }));
vi.mock("./register/registration-form", () => ({ RegistrationForm: () => null }));
vi.mock("./components/account-link-forms", () => ({ VerificationRequestForm: () => <button>Send / Resend Verification Link</button> }));

const candidate: AuthIdentity = { id: "demo-marcus", accountCode: "demo-marcus", name: "Marcus Vance", role: "CANDIDATE", sessionVersion: 0, isSyntheticFixture: true, emailVerifiedAt: "2026-11-20T00:00:00.000Z", demoLabel: "DEMO - SYNTHETIC" };
const admin: AuthIdentity = { ...candidate, id: "admin-michael", accountCode: "admin-michael", name: "Michael Anthony Sprague", role: "ADMIN_REVIEWER" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.redirect.mockImplementation((path) => { throw new Error(`REDIRECT:${path}`); });
  mocks.notFound.mockImplementation(() => { throw new Error("DENIED"); });
  mocks.usePathname.mockReturnValue("/dashboard");
});

describe("protected role-routing shell", () => {
  it.each([[candidate, "/dashboard"], [admin, "/admin"]] as const)("routes verified $0.role sessions to %s", async (identity, destination) => {
    mocks.requireSession.mockResolvedValue(identity);
    await expect(HomePage({ searchParams: Promise.resolve({}) })).rejects.toThrow(`REDIRECT:${destination}`);
    await expect(SignInPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(`REDIRECT:${destination}`);
    await expect(RegistrationPage()).rejects.toThrow(`REDIRECT:${destination}`);
  });

  it("offers anonymous visitors the mission and direct entry to both account forms", async () => {
    mocks.requireSession.mockRejectedValue(new AuthorizationError(401));
    const landing = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }));
    for (const text of [
      "100% Free Forever", "Learn to Evaluate AI Responses", "Built for justice-impacted and nontraditional talent",
      "No Resume Required · No Fees · Earn a Pilot Credential", "✕ Math Error", "✓ Verified &amp; Accurate",
      "9 a.m. to 1 p.m. is 4 hours, so Response B is correct.", "Factual Accuracy · Rubric-First Grading",
      "Learn, Practice, and Show What You Know", "Reinforcement Learning from Human Feedback (RLHF)",
      "Pass the timed Generalist Qualification Exam to earn a pilot credential after human review.",
      "Six Generalist Skill Areas", "Timed Qualification Exam", "Human-Reviewed Credentials",
      "Lessons · Untimed", "Practice · Untimed", "Timed Exam · Human Reviewed",
      "Ready to Build Your AI Evaluation Skills?", "Pilot &amp; Transparency",
      "Open Beta registration is available", "third-party endorsement",
      "Generalist skill areas are specific to RaterReady", "A pilot credential does not guarantee employment",
    ]) {
      expect(landing).toContain(text);
    }
    expect(landing.match(/href="\/register">Create a Free Learner Account</g)).toHaveLength(2);
    expect(landing).toContain('href="/login">Sign In</a>');
    expect(landing).not.toContain("data-synthetic-badge");
    expect(landing).toContain("Simulated example");
    expect(renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ error: "private account details" }) })) ).not.toContain("private account details");
    expect(renderToStaticMarkup(await RegistrationPage())).toContain('href="/login"');
    expect(renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({}) }))).toContain('href="/register"');
  });

  it("puts sign-in before account creation and shows only the allowlisted session fallback notice", async () => {
    mocks.requireSession.mockRejectedValue(new AuthorizationError(401));
    const html = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ notice: "registration-sign-in" }) }));
    expect(html).toContain('class="inline-link"');
    expect(html).toContain("Your RaterReady Account");
    expect(html).toContain('href="/forgot-password">Forgot Your Password?</a>');
    expect(html).toContain("New Here? Create a Free Learner Account");
    expect(html).toContain(REGISTRATION_SIGN_IN_NOTICE);
    expect(html).toContain('role="status"');
    expect(html.indexOf('aria-label="Sign in to RaterReady"')).toBeLessThan(html.indexOf("New Here?"));
    const unknown = renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({ notice: "private-provider-error" }) }));
    expect(unknown).not.toContain(REGISTRATION_SIGN_IN_NOTICE);
    expect(unknown).not.toContain("private-provider-error");
  });

  it("calls the exact page guard and withholds content from an unauthorized role", async () => {
    mocks.requireCandidate.mockResolvedValue(candidate);
    mocks.requireAdmin.mockRejectedValue(new AuthorizationError(403));
    expect(await CandidateDashboardPage({ searchParams: Promise.resolve({}) })).toMatchObject({ props: { user: candidate } });
    await expect(AdminConsolePage()).rejects.toThrow("DENIED");
    mocks.requireCandidate.mockRejectedValue(new AuthorizationError(403));
    await expect(CandidateDashboardPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("DENIED");
    expect(mocks.requireAdmin).toHaveBeenCalled();
    expect(mocks.requireCandidate).toHaveBeenCalledTimes(2);
  });

  it("requires a current session before signing out and uses a fixed return URL", async () => {
    mocks.requireSession.mockResolvedValue(candidate);
    await submitSignOut();
    expect(mocks.signOut).toHaveBeenCalledWith({ redirectTo: "/login" });
    mocks.signOut.mockClear();
    mocks.requireSession.mockRejectedValue(new AuthorizationError(401));
    await expect(submitSignOut()).rejects.toMatchObject({ status: 401 });
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it.each([candidate, admin])("shows $role identity, release status and sign-out in shared navigation", (identity) => {
    const html = renderToStaticMarkup(<AuthenticatedNavigation user={identity} />);
    expect(html).toContain(identity.name);
    expect(html).toContain(identity.role === "CANDIDATE" ? "Candidate" : "Admin reviewer");
    expect(html).toContain(identity.role === "CANDIDATE" ? "Open Beta" : "DEMO - SYNTHETIC");
    expect(html).toContain("Sign Out");
    expect(html).not.toContain("passwordHash");
    expect(html).not.toMatch(/<select|type="radio"|href=".*(?:signup|register)/);
  });

  it.each([candidate, admin])("renders $role navigation before the shared main landmark", async (identity) => {
    mocks.requireSession.mockResolvedValue(identity);
    const html = renderToStaticMarkup(await RootLayout({ children: <h1>Guarded page content</h1> }));
    expect(mocks.requireSession).toHaveBeenCalledOnce();
    expect(html).toContain(identity.name);
    expect(html).toContain(identity.role === "CANDIDATE" ? "authenticated-shell learner-shell" : "authenticated-shell operator-shell");
    expect(html.indexOf('aria-label="Main navigation"')).toBeLessThan(html.indexOf('<main id="main-content"'));
    expect(html.match(/>Sign Out</g)).toHaveLength(1);
    expect(html.match(/<main /g)).toHaveLength(1);
    expect(html.match(/data-synthetic-badge="true"/g) ?? []).toHaveLength(identity.role === "CANDIDATE" ? 0 : 1);
    expect(html).not.toContain("demo-notice");
    expect(html.includes('aria-label="Tour"')).toBe(identity.role === "CANDIDATE");
    expect(html.includes("Operator Console")).toBe(identity.role === "ADMIN_REVIEWER");
    expect(html.includes("RaterReady · Reviewer operations")).toBe(identity.role === "ADMIN_REVIEWER");
    const footer = html.slice(html.indexOf('<footer class="site-footer">'));
    if (identity.role === "CANDIDATE") {
      expect(footer).toContain('<p class="site-footer-disclaimer">RaterReady is independent and has no third-party endorsement.</p><p>RaterReady · Free, independent AI evaluation training</p>');
    } else {
      expect(footer).not.toContain("site-footer-disclaimer");
    }
    expect(html.includes('class="status-badge status-neutral">Recommended</span>')).toBe(identity.role === "CANDIDATE");
  });

  it("marks early access and offers sign-in alongside the walkthrough in the landing header", async () => {
    mocks.requireSession.mockRejectedValue(new AuthorizationError(401));
    mocks.usePathname.mockReturnValue("/");
    const landing = await HomePage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(await RootLayout({ children: landing }));
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(html).toMatch(/<head><script>[\s\S]*prefers-color-scheme[\s\S]*<\/script><\/head><body>/);
    expect(html.match(/class="theme-switcher"/g)).toHaveLength(1);
    expect(header).toContain('aria-label="How It Works"');
    expect(header).toContain('href="/login">Sign In</a>');
    expect(html).toContain('class="product-walkthrough"');
    expect(header).toContain('aria-label="Switch to Dark Mode" title="Switch to Dark Mode"');
    expect(header).toContain(">Dark</span>");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('<span class="role-badge">Open Beta</span>');
    expect(html).not.toContain("account-notice");
    expect(header).not.toContain("DEMO - SYNTHETIC");
    expect(html).toContain('<footer class="site-footer"><p>RaterReady · Free, independent AI evaluation training</p></footer>');
    expect(html).not.toContain('aria-label="Main navigation"');
    expect(html).not.toContain("authenticated-shell");
    expect(html).not.toContain("Sign Out");
  });

  it.each([["/login", false], ["/register", true], ["/forgot-password", true]])(
    "renders the public header sign-in shortcut on %s only when it leads to another page",
    async (pathname, hasSignIn) => {
      mocks.requireSession.mockRejectedValue(new AuthorizationError(401));
      mocks.usePathname.mockReturnValue(pathname);
      const html = renderToStaticMarkup(await RootLayout({ children: null }));
      expect(html.includes('href="/login">Sign In</a>')).toBe(hasSignIn);
      expect(html).toContain('aria-label="How It Works"');
    },
  );

  it.each([true, false])("offers account creation on the sign-in page when enrollment is %s", async (enrollmentOpen) => {
    mocks.requireSession.mockRejectedValue(new AuthorizationError(401));
    mocks.usePathname.mockReturnValue("/login");
    vi.stubEnv("ALLOW_PUBLIC_REGISTRATION", String(enrollmentOpen));
    try {
      const html = renderToStaticMarkup(await RootLayout({ children: null }));
      expect(html.includes('href="/register">Create Account</a>')).toBe(enrollmentOpen);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("separates the verified live account badge from synthetic scenario content", async () => {
    const live = { ...candidate, isSyntheticFixture: false, demoLabel: null };
    mocks.requireSession.mockResolvedValue(live);
    const html = renderToStaticMarkup(await RootLayout({ children: <p>DEMO - SYNTHETIC scenario fixture</p> }));
    const navigation = renderToStaticMarkup(<AuthenticatedNavigation user={live} />);
    expect(navigation).toContain("Open Beta");
    expect(navigation).not.toContain("DEMO - SYNTHETIC");
    expect(html).not.toContain("account-notice");
    expect(html).toContain("DEMO - SYNTHETIC scenario fixture");
    expect(html).not.toContain('aria-label="Synthetic demonstration access"');
    expect(html).not.toContain("signed in with a synthetic demonstration account");
    expect(html.slice(html.indexOf("<header"), html.indexOf("</header>"))).not.toContain("DEMO - SYNTHETIC");
  });

  it("shows verification pending only for unverified live accounts without an intrusive alert", async () => {
    mocks.requireSession.mockResolvedValue({ ...candidate, isSyntheticFixture: false, emailVerifiedAt: null, demoLabel: null });
    const html = renderToStaticMarkup(await RootLayout({ children: <p>Learning</p> }));
    expect(html).toContain("Email verification pending");
    expect(html).not.toContain('role="alert"');
    mocks.requireSession.mockResolvedValue(candidate);
    expect(renderToStaticMarkup(await RootLayout({ children: <p>Learning</p> }))).not.toContain("Email verification pending");
  });
});

it.each([[candidate, "/dashboard?tour=1"], [admin, "/admin"]] as const)("routes a shared tour by the verified $0.role identity", async (user, path) => {
  mocks.requireSession.mockResolvedValue(user);
  await expect(SignInPage({ searchParams: Promise.resolve({ tour: "1" }) })).rejects.toThrow(`REDIRECT:${path}`);
});
