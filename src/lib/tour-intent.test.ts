import { expect, it } from "vitest";
import { assessmentReturnPath } from "./assessment-return";
import { tourDestination, tourFormRequested, tourRequested } from "./tour-intent";

it("recognizes only a single tour flag, independent of assessment recovery", () => {
  expect(tourRequested({ tour: "1" })).toBe(true);
  expect(assessmentReturnPath(tourDestination)).toBeUndefined();
  for (const tour of [1, true, undefined, ["1", "1"], "true", " 1", "/dashboard?tour=1", "//other.invalid"]) {
    expect(tourRequested({ tour })).toBe(false);
  }
  expect(tourRequested({ tour: "1", callbackUrl: "https://other.invalid" })).toBe(false);
  const form = new FormData();
  form.set("tour", "1");
  expect(tourFormRequested(form)).toBe(true);
  form.append("tour", "1");
  expect(tourFormRequested(form)).toBe(false);
  form.set("tour", "1");
  form.set("redirectTo", "/diagnostic");
  expect(tourFormRequested(form)).toBe(false);
});
