export const tourDestination = "/dashboard?tour=1";
export const tourLogin = "/login?tour=1";

/** Accept a single literal flag, never a destination supplied by a viewer. */
export function tourRequested(params: Record<string, unknown>) {
  return Object.keys(params).length === 1 && params.tour === "1";
}

/** Assessment return fields and duplicate form flags cannot also request a tour. */
export function tourFormRequested(data: FormData) {
  const flags = data.getAll("tour");
  return !data.has("redirectTo") && flags.length === 1 && flags[0] === "1";
}
