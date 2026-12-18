import { describe, expect, it } from "vitest";
import { countSentences, validateSentenceRange } from "./sentence-count";

describe("English sentence counting", () => {
  it.each([
    ["", 0], [" \n\t ", 0], ["... ?! — 。", 0], ["! First. ??? Second!", 2],
    ["Dr. Lee works in the U.S. Navy. She reviewed both replies.", 2],
    ["The source covers the U.S. It excludes Canada.", 2],
    ["The U.S. rate was 3.14 percent. The estimate was 3.15.", 2],
    ['She wrote "Check again." He agreed.', 2],
    ["“Is that correct?” “Yes!”", 2],
    ["An unfinished draft", 1],
  ] as const)("counts %j", (text, expected) => {
    expect(countSentences(text)).toBe(expected);
  });

  it.each([[1, "too-short"], [2, "ok"], [3, "ok"], [4, "ok"], [5, "too-long"]] as const)(
    "validates %i sentences against inclusive bounds", (count, status) => {
      expect(validateSentenceRange("Reason. ".repeat(count), 2, 4))
        .toEqual({ count, min: 2, max: 4, valid: status === "ok", status });
    });

  it("skips absent bounds and honors each configured limit", () => {
    expect(validateSentenceRange("", null, null)).toEqual({ count: 0, min: null, max: null, valid: true, status: "ok" });
    expect(validateSentenceRange("One.")).toEqual({ count: 1, min: undefined, max: undefined, valid: true, status: "ok" });
    expect(validateSentenceRange("One.", 2, null).status).toBe("too-short");
    expect(validateSentenceRange("One. Two.", undefined, 1).status).toBe("too-long");
  });
});
