import { publicRegistrationAllowed } from "../../../server/auth/registration-policy";
import { PublicEntryLinks } from "../../components/public-entry-links";

/** Public entry points remain available for both verified and unavailable credentials. */
export function LearnMore() {
  return (
    <section className="learning-section" aria-labelledby="verification-learn-heading">
      <h2 id="verification-learn-heading">Learn with RaterReady</h2>
      <p>Free AI evaluation training for justice-impacted and nontraditional talent. {publicRegistrationAllowed() ? "Create a free Open Beta learner account or sign in to an existing account." : "Sign in with an existing learner or demonstration account."}</p>
      <PublicEntryLinks />
    </section>
  );
}
