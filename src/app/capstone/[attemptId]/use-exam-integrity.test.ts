// @vitest-environment jsdom
import { expect, it } from "vitest";
import { isCaptureShortcut } from "./use-exam-integrity";

it("matches capture and print without intercepting ordinary editing or navigation", () => {
  for (const init of [{ key: "PrintScreen" }, { key: "p", ctrlKey: true }, { key: "P", metaKey: true },
    ...["3", "4", "5"].map((key) => ({ key, metaKey: true, shiftKey: true })),
    { key: "$", code: "Digit4", metaKey: true, shiftKey: true }]) {
    expect(isCaptureShortcut(new KeyboardEvent("keydown", init))).toBe(true);
  }
  for (const key of ["Tab", "ArrowLeft", "Backspace", "p", "3", "c", "v"]) {
    expect(isCaptureShortcut(new KeyboardEvent("keydown", { key }))).toBe(false);
  }
});
