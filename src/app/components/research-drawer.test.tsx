// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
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
  const input = screen.getByLabelText("Web Search Terms") as HTMLInputElement;
  const original = ["-exclude", "intitle:"].includes(chip) ? "annual price" : "annual price index";
  fireEvent.change(input, { target: { value: original } });
  input.setSelectionRange(7, original.length);
  fireEvent.click(screen.getByRole("button", { name: chip }));
  expect(input.value).toBe(expected);
  expect(document.activeElement).toBe(input);
});
it("omits all operator controls and guidance in an exam", () => {
  const { container } = render(<ResearchDrawer attemptId="exam" clevelandShowcase />);
  expect(container.textContent).not.toMatch(/site:\.gov|intitle:|How to Use Search Operators|Sample Query/);
  expect(screen.getByText(/Verify primary sources directly/)).toBeDefined();
});

it.each([403, 502])("keeps an unavailable source preview inside the drawer (%s)", async status => {
  const fetcher = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ entries: [{ title: "Source", link: "https://example.org", domain: "example.org", snippet: "", date: null }] }))
    .mockResolvedValueOnce(new Response(null, { status }));
  try {
    render(<ResearchDrawer />);
    screen.getByRole("dialog", { hidden: true }).setAttribute("open", "");
    fireEvent.change(screen.getByLabelText("Web Search Terms"), { target: { value: "test" } });
    fireEvent.click(screen.getByRole("button", { name: "Search for Verification Sources" }));
    fireEvent.click(await screen.findByRole("button", { name: "Preview Source" }));
    expect(await screen.findByText(/Preview unavailable/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Back to Results/ }));
    expect(screen.getByRole("button", { name: "Preview Source" })).toBeDefined();
  } finally { fetcher.mockRestore(); }
});

it("fills and focuses the showcase query while leaving search to the presenter", () => {
  const fetcher = vi.spyOn(globalThis, "fetch");
  try {
    render(<ResearchDrawer clevelandShowcase />);
    screen.getByRole("dialog", { hidden: true }).setAttribute("open", "");
    const query = screen.getByLabelText<HTMLInputElement>("Web Search Terms");
    fireEvent.change(query, { target: { value: "previous search" } });
    fireEvent.click(screen.getByRole("button", { name: "Sample Query: Grover Cleveland's presidential terms" }));
    expect(query.value).toBe("Grover Cleveland's presidential terms");
    expect(document.activeElement).toBe(query);
    expect(fetcher).not.toHaveBeenCalled();
  } finally { fetcher.mockRestore(); }
});
