import { LearnMore } from "./learn-more";

/** Identical anonymous 404 for all unavailable credentials, including withdrawn consent. */
export default function CredentialNotFound() {
  return <article className="page-card learning-page">
    <p className="eyebrow">RaterReady · Public verification</p><h1>Credential unavailable</h1>
    <p>This credential is unavailable for public verification.</p>
    <LearnMore />
  </article>;
}
