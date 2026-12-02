import { afterEach, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ThemeToggle from "./ThemeToggle";

afterEach(() => { cleanup(); localStorage.removeItem("fa-theme"); delete document.documentElement.dataset.theme; });

// Appearance changes persist without affecting the current account or route.
test("switches between dark and light and remembers the choice", () => {
  document.documentElement.dataset.theme = "light";
  render(<ThemeToggle />);
  const button = screen.getByRole("button", { name: "Dark mode" });
  expect(button).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(button);
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("fa-theme")).toBe("dark");
  expect(button).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button);
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(localStorage.getItem("fa-theme")).toBe("light");
});
