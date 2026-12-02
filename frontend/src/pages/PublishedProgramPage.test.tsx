import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import PublishedProgramPage from "./PublishedProgramPage";
import { loadPublished, sprintRequest } from "../services/sprint4Service";

vi.mock("../components/header", () => ({ default: () => <header>FLYING ANGELS</header> }));
vi.mock("../services/sprint4Service", async original => ({ ...await original<typeof import("../services/sprint4Service")>(), loadPublished: vi.fn(), sprintRequest: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(sprintRequest).mockResolvedValue({ meetName: "Ontario Championship", startDate: "2027-06-12", endDate: "2027-06-14", location: "Toronto" });
  vi.mocked(loadPublished).mockResolvedValue({ revision: 2, publishedRevision: 2, publishedAt: "2027-06-01T15:00:00Z", cancelled: false, content: { instructions: "Published instructions", days: [] } });
});

// Keep program routes under a real router while mocking only authorized API reads.
function renderPage() { return render(<MemoryRouter initialEntries={["/portal/meets/7/program"]}><Routes><Route path="/portal/meets/:meetId/program" element={<PublishedProgramPage />} /></Routes></MemoryRouter>); }

it("shows nominated-meet context and switches to the personal published schedule", async () => {
  renderPage();
  expect(await screen.findByRole("heading", { name: "Ontario Championship" })).toBeInTheDocument();
  expect(screen.getByText("Published instructions")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Publish|Edit Session/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "My Schedule" }));
  expect(await screen.findByRole("heading", { name: "No sessions assigned yet" })).toBeInTheDocument();
  expect(loadPublished).toHaveBeenLastCalledWith(7, true, expect.any(AbortSignal));
});

it("shows unavailable-content feedback without ever requesting a draft", async () => {
  vi.mocked(loadPublished).mockRejectedValue(new Error("No program has been published for this meet yet"));
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("No program has been published");
  expect(sprintRequest).toHaveBeenCalledWith("/api/portal/meets/7", "GET", undefined, expect.any(AbortSignal));
  expect(vi.mocked(sprintRequest).mock.calls.every(([url]) => !url.includes("/draft"))).toBe(true);
});
