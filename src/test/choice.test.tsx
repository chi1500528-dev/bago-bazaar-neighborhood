import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Choice } from "@/components/ui/choice";
import { DateChoice } from "@/components/ui/date-choice";
vi.mock("@/lib/app-state", () => ({ useApp: () => ({ lang: "en" }) }));
it("keeps disabled options, numeric zero and an explicit empty choice distinct", async () => {
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.scrollIntoView ??= () => {};
  const set = vi.fn();
  render(
    <Choice aria-label="Category" value={0} onValueChange={set}>
      <option value="">All</option>
      <option value={0}>Zero</option>
      <option value="x" disabled>
        Hidden
      </option>
    </Choice>,
  );
  const button = screen.getByRole("combobox");
  expect(button).toHaveTextContent("Zero");
  fireEvent.keyDown(button, { key: "Enter" });
  expect(await screen.findByRole("option", { name: "Hidden" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  fireEvent.click(screen.getByRole("option", { name: "All" }));
  expect(set).toHaveBeenCalledWith("");
});
it("keeps local dates, blocks future sales dates and lets users clear", async () => {
  const set = vi.fn();
  render(<DateChoice label="Date" value="2026-10-05" max="2026-10-05" onValueChange={set} />);
  fireEvent.click(screen.getByRole("button", { name: /Date/ }));
  expect(await screen.findByRole("button", { name: / 6 October 2026/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(set).toHaveBeenCalledWith("");
});
