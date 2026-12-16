import { expect, it } from "vitest";
import { routeAccess } from "./route-policy";

it("allows anonymous access only to the specific intro HTML file", () => {
  expect(routeAccess("/raterready-intro.html")).toBe("public");
  expect(routeAccess("/raterready-intro.html/extra")).toBe("authenticated");
  expect(routeAccess("/other.html")).toBe("authenticated");
  expect(routeAccess("/dashboard")).toBe("candidate");
  expect(routeAccess("/admin")).toBe("admin");
});
