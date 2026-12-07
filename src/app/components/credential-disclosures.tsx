import { SyntheticText } from "./demo-badge";
import { credentialDisclosure } from "../../lib/credential-content";

/** Always show synthetic/pilot and evidence limitations beside a credential; never imply third-party certification. */
export function CredentialDisclosures({ includeCompetencies = true, isDemo, disclosedAbove = false }: { isDemo: boolean; includeCompetencies?: boolean; disclosedAbove?: boolean }) {
  const label = !isDemo ? "Closed Alpha credential"
    : disclosedAbove ? "Preliminary pilot credential · demonstration" : credentialDisclosure.label;
  return <div className="demo-notice"><p className="notice-label"><SyntheticText>{label}</SyntheticText></p>
    {includeCompetencies && <p><SyntheticText>{credentialDisclosure.competencies}</SyntheticText></p>}<p><SyntheticText>{credentialDisclosure.evidence}</SyntheticText></p></div>;
}
