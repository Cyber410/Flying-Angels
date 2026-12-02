import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import DashboardPage from "./DashboardPage";
import { useAuth } from "../auth/authContext";
import { sprintRequest } from "../services/sprint4Service";
import type { DashboardSummary } from "../services/sprint4Service";
import type { UserRole } from "../types/auth";

vi.mock("../auth/authContext", () => ({ useAuth: vi.fn() }));
vi.mock("../components/header", () => ({ default: () => <header>FLYING ANGELS</header> }));
vi.mock("../components/NotificationFeed", () => ({ default: () => <p>Existing notification feed</p> }));
vi.mock("../services/sprint4Service", async original => ({ ...await original<typeof import("../services/sprint4Service")>(), sprintRequest: vi.fn() }));

const summary: DashboardSummary = {
  statistics: { "Total athletes": 128, "Upcoming meets": 1, "Pending responses": 12, "Unpublished programs": 2 },
  meets: [{ id: 7, name: "Ontario Championship", startDate: "2027-06-12", endDate: "2027-06-14", location: "Toronto", nominatedAthletes: 24, pendingResponses: 12, availabilityStatus: "PENDING", availabilityId: 9 }],
  actions: [{ title: "Review 12 Pending responses", destination: "/availability?meetId=7" }], nextEvent: null, allCaughtUp: false,
};

// Render an authorized role without contacting the backend or email services.
function renderRole(role: UserRole, permissions: string[]) {
  vi.mocked(useAuth).mockReturnValue({ session: { authenticationRequired: true, user: { id: 1, name: "Alex Carter", email: "alex@example.test", role, active: true, athleteId: role === "ATHLETE" ? 7 : null, accountStatus: "ACTIVE" }, permissions }, loading: false, error: "", refresh: vi.fn(), login: vi.fn(), logout: vi.fn(), can: permission => permissions.includes(permission) });
  return render(<MemoryRouter><DashboardPage /></MemoryRouter>);
}

beforeEach(() => { vi.clearAllMocks(); vi.mocked(sprintRequest).mockResolvedValue(structuredClone(summary)); });

it("keeps admin metrics, meets, actions and shortcuts connected to their existing destinations", async () => {
  renderRole("ADMIN", ["MANAGE_ATHLETES", "MANAGE_MEETS", "MANAGE_USERS", "IMPORT", "MANAGE_RESULTS", "MANAGE_AVAILABILITY"]);
  expect(await screen.findByRole("region", { name: "Academy summary" })).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Academy summary" })).getByText("128")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Welcome, Alex Carter" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Add Athlete" })).toHaveAttribute("href", "/athletes?action=add");
  expect(screen.getByRole("link", { name: "Ontario Championship" })).toHaveAttribute("href", "/meets/7");
  expect(screen.getByRole("link", { name: "Edit Program" })).toHaveAttribute("href", "/meets/7?tab=program");
  expect(screen.getByRole("link", { name: "Review 12 Pending responses" })).toHaveAttribute("href", "/availability?meetId=7");
  expect(screen.getByText("Existing notification feed")).toBeInTheDocument();
});

it("keeps coach actions within their existing permissions", async () => {
  renderRole("COACH", ["MANAGE_RESULTS", "MANAGE_AVAILABILITY"]);
  await screen.findByRole("region", { name: "Academy summary" });
  expect(screen.getByRole("link", { name: "Record Results" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Edit Program" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Manage Users" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Create Meet" })).not.toBeInTheDocument();
});

it("shows the athlete caught-up state and retains their personal program links", async () => {
  vi.mocked(sprintRequest).mockResolvedValue({ ...summary, actions: [], allCaughtUp: true, statistics: { "Nominated meets": 1, "Pending responses": 0 } });
  renderRole("ATHLETE", []);
  expect(await screen.findByText("All Caught Up")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "My Profile" })).toHaveAttribute("href", "/portal/profile");
  expect(screen.getByRole("link", { name: "Ontario Championship" })).toHaveAttribute("href", "/portal/meets/7/program");
  expect(screen.queryByRole("link", { name: "Edit Program" })).not.toBeInTheDocument();
});

it("handles an empty upcoming-meet list without inventing statistics or events", async () => {
  vi.mocked(sprintRequest).mockResolvedValue({ ...summary, meets: [], actions: [], statistics: { "Upcoming meets": 0 } });
  renderRole("COACH", []);
  expect(await screen.findByText("No upcoming meets are available.")).toBeInTheDocument();
  expect(screen.getByText("No outstanding actions.")).toBeInTheDocument();
  expect(screen.queryByText("Ontario Championship")).not.toBeInTheDocument();
});
