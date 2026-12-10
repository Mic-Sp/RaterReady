import Link from "next/link";
import type { CapstoneReadiness } from "../../server/capstone/service";

/** Explain the post-review practice requirement using the same server decision on both candidate pages. */
export function RetakePractice({ remediation }: Pick<CapstoneReadiness, "remediation">) {
  if (!remediation) return null;
  if (remediation === "COMPLETE") return <p>Post-review practice complete.</p>;
  return <p>Submit one Generalist practice scenario after your first attempt is reviewed. You can repeat a familiar scenario.
    If you receive “Needs revision,” revise it and submit again.{" "}
    <Link href="/practice" className="inline-link">Open Generalist Practice</Link></p>;
}
