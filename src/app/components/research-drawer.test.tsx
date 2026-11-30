// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ResearchDrawer } from "./research-drawer";
afterEach(cleanup);

it.each([
  ['"exact phrase"', 'annual "price index"'],
  ["site:.gov", "annual price index site:.gov"],
  ["site:.edu", "annual price index site:.edu"],
  ["-exclude", "annual -price"],
  ["intitle:", "annual intitle:price"],
])("inserts %s at the learner's selection", (chip, expected) => {
  render(<ResearchDrawer />);
  screen.getByRole("dialog", { hidden: true }).setAttribute("open", "");
  const input = screen.getByLabelText("Search publisher records") as HTMLInputElement;
  const original = ["-exclude", "intitle:"].includes(chip) ? "annual price" : "annual price index";
  fireEvent.change(input, { target: { value: original } });
  input.setSelectionRange(7, original.length);
  fireEvent.click(screen.getByRole("button", { name: chip }));
  expect(input.value).toBe(expected);
  expect(document.activeElement).toBe(input);
});
it("omits all operator controls and guidance in an exam", () => {
  const { container } = render(<ResearchDrawer attemptId="exam" />);
  expect(container.textContent).not.toMatch(/site:\.gov|intitle:|How to use search operators/);
  expect(screen.getByText(/Verify primary sources directly/)).toBeDefined();
});
