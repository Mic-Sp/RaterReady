import { headers } from "next/headers";
import { ImageResponse } from "next/og";
import { prisma } from "../../../lib/prisma";
import { admitVerification } from "../../../server/credentials/verification-budget";
import { getPublicCredential } from "../../../server/credentials/service";

export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "RaterReady Generalist credential verification";

/** Recheck consent on every image request. Omit personal identifiers from third-party preview caches. */
export default async function CredentialImage({ params }: { params: Promise<{ credentialCode: string }> }) {
  const { credentialCode } = await params;
  const credential = admitVerification(await headers()) ? await getPublicCredential(prisma, credentialCode) : null;
  const responseHeaders = { "Cache-Control": "private, no-store, max-age=0" };
  if (!credential) return new Response(null, { status: 404, headers: responseHeaders });
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%",
      padding: 70, backgroundColor: "#102d36", color: "#ffffff", borderTop: "16px solid #80dfc6", fontSize: 36 }}>
      <div>RaterReady</div>
      <div style={{ fontSize: 76 }}>Generalist Qualification Exam</div>
      <div>{`Verified credential · ${new Date(credential.issuedAt).getUTCFullYear()}`}</div>
      <div style={{ color: "#a2ebda" }}>{credential.isDemo ? "Synthetic pilot credential" : "Open Beta"}</div>
    </div>, { ...size, headers: responseHeaders });
}
