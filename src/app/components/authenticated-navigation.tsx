import Link from "next/link";
import { DemoBadge, SyntheticText } from "./demo-badge";
import type { AuthIdentity } from "../../server/auth/accounts";
import { submitSignOut } from "../actions/session";
import { NavigationLinks } from "./navigation-links";
import type { WorkflowLabState } from "./workflow-lab-promotion";

/** Header navigation receives a database-verified identity; pages/actions retain their own role guards. */
export function AuthenticatedNavigation({ user, workflowLab }: { user: AuthIdentity; workflowLab?: WorkflowLabState | null }) {
  return <div className="authenticated-navigation">
    <div className="navigation-identity">
      <p><span className="account-label">Signed in as </span><strong title={user.role === "ADMIN_REVIEWER" ? user.name : undefined}><SyntheticText>{user.name}</SyntheticText></strong></p>
      <div className="account-controls">
        <span className="role-badge"><SyntheticText>{user.role === "ADMIN_REVIEWER" ? "Admin reviewer" : "Candidate"}</SyntheticText></span>
        {user.role === "ADMIN_REVIEWER" && user.isSyntheticFixture ? <DemoBadge /> : <span className="role-badge">Open Beta</span>}
        {(user.role === "ADMIN_REVIEWER" || !user.isSyntheticFixture) && <Link prefetch={false} href="/account" className="account-action">Your Account</Link>}
        <form action={submitSignOut}><button type="submit" className="account-action">Sign Out</button></form>
      </div>
    </div>
    <NavigationLinks role={user.role} userId={user.id} workflowLab={workflowLab} />
  </div>;
}
