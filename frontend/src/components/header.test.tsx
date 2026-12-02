import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Header from "./header";

describe("shared navigation", /* Group the shared navigation checks. */ () => {
  it.each(["/athletes", "/athletes/7"])("keeps Athletes active at %s", /* Verify the same behaviour for each supplied test case. */ (path) => {
    render(<MemoryRouter initialEntries={[path]}><Header /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Athletes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "FLYING ANGELS" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("FA")).not.toBeInTheDocument();
  });

  it("navigates between Meets, Results, and the athlete directory", /* Verify that navigates between Meets, Results, and the athlete directory. */ async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/athletes"]}>
        <Header />
        <Routes>
          <Route path="/athletes" element={<p>Athlete directory</p>} />
          <Route path="/meets" element={<p>Meets destination</p>} />
          <Route path="/results" element={<p>Results destination</p>} />
        </Routes>
      </MemoryRouter>
    );
    const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
    await user.click(nav.getByRole("link", { name: "Meets" }));
    expect(screen.getByText("Meets destination")).toBeInTheDocument();
    expect(nav.getByRole("link", { name: "Meets" })).toHaveAttribute("aria-current", "page");
    await user.click(nav.getByRole("link", { name: "Results" }));
    expect(screen.getByText("Results destination")).toBeInTheDocument();
    await user.click(nav.getByRole("link", { name: "Athletes" }));
    expect(screen.getByText("Athlete directory")).toBeInTheDocument();
  });

  it("links to the active Import page", /* Verify that links to the active Import page. */ () => {
    render(<MemoryRouter initialEntries={["/import"]}><Header /></MemoryRouter>);
    const link = screen.getByRole("link", { name: "Import" });
    expect(link).toHaveAttribute("href", "/import");
    expect(link).toHaveAttribute("aria-current", "page");
  });
});

// Branding returns to the dashboard without adding a separate navigation tab.
it("uses the academy branding as the dashboard home link", async () => {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={["/athletes"]}><Header /><Routes>
    <Route path="/athletes" element={<p>Directory destination</p>} />
    <Route path="/" element={<p>Dashboard destination</p>} />
  </Routes></MemoryRouter>);
  expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "FLYING ANGELS" }));
  expect(screen.getByText("Dashboard destination")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Athletes" })).not.toHaveAttribute("aria-current");
});
