import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import ProgramDisplay from "./ProgramDisplay";
import type { ProgramSession } from "../services/sprint4Service";

// Build a single read-only session for ordering and publication-view checks.
function session(id: string, time: string | null, conditional = false): ProgramSession {
  return { id, eventId: 1, categoryId: 1, eventName: `100m ${id}`, categoryName: "100m", round: "FINAL", reportingTime: null, reportingTbc: true, startTime: time, startTbc: time === null, location: "Track", conditional };
}

it("orders sessions by start time, puts TBC last, and retains conditional rounds and instructions", () => {
  render(<ProgramDisplay content={{ instructions: "Wear club uniform", days: [{ id: "day", date: "2027-06-12", instructions: "Report at the east gate", sessions: [session("later", "14:00"), session("unknown", null, true), session("early", "09:00")] }] }} />);
  const rows = screen.getAllByRole("row").slice(1);
  expect(within(rows[0]).getByText("100m early")).toBeInTheDocument();
  expect(within(rows[1]).getByText("100m later")).toBeInTheDocument();
  expect(within(rows[2]).getByText("Conditional")).toBeInTheDocument();
  expect(screen.getByText("9:00 AM")).toBeInTheDocument();
  expect(screen.getByText("Wear club uniform")).toBeInTheDocument();
  expect(screen.getByText("Report at the east gate")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Edit|Delete|Publish/ })).not.toBeInTheDocument();
});
