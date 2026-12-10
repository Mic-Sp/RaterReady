"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Offer the next account action while respecting the server's public enrollment setting. */
export function PublicAccountLink({ enrollmentOpen }: { enrollmentOpen: boolean }) {
  const pathname = usePathname();
  if (pathname === "/login") {
    return enrollmentOpen ? <Link className="public-account-link" href="/register">Create Account</Link> : null;
  }
  return <Link className="public-account-link" href="/login">Sign In</Link>;
}
