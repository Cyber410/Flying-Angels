import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import AssignAthletesDialog from "./AssignAthletesDialog";
import { sprintRequest } from "../services/sprint4Service";
import { getAthletes } from "../services/athleteService";
import { assignEventAthletes } from "../services/eventService";
import { buildAthlete } from "../test/athleteTestData";
import { sampleMeetProfile } from "../data/sampleMeet";

vi.mock("../services/sprint4Service", () => ({ sprintRequest: vi.fn() }));
vi.mock("../services/athleteService");vi.mock("../services/eventService");
beforeEach(/* Reset test state and mocks before each test. */ ()=>{ vi.resetAllMocks(); vi.mocked(sprintRequest).mockResolvedValue({ configured: false, bands: [], ageRule: "" }); });
it("persists selected athletes before reporting a successful assignment",/* Verify that persists selected athletes before reporting a successful assignment. */ async()=>{
  const user=userEvent.setup();vi.mocked(getAthletes).mockResolvedValue([buildAthlete()]);
  vi.mocked(assignEventAthletes).mockResolvedValue([{participationId:1,athleteId:1,firstName:"Maya",lastName:"Johnson",eventId:1,eventName:"100M",meetId:1,meetName:"Open",categoryId:1,categoryName:"100M",note:""}]);
  const assigned=vi.fn();render(<AssignAthletesDialog event={{...sampleMeetProfile.events[0],id:1}} assignedIds={[]} onAssigned={assigned} onClose={vi.fn()} />);
  await user.click(await screen.findByRole("checkbox"));await user.click(screen.getByRole("button",{name:"Assign Selected (1)"}));
  await waitFor(/* Wait until the expected asynchronous UI update is visible. */ ()=>expect(assigned).toHaveBeenCalledWith([expect.objectContaining({participationId:1,result:null})]));
  expect(assignEventAthletes).toHaveBeenCalledWith(1,[1]);
});

// Club bands use the event date and do not discard selections hidden by filters.
it("combines gender and club age groups while retaining selections", async () => {
  const user = userEvent.setup();
  vi.mocked(sprintRequest).mockResolvedValue({ configured: true, bands: [{ label: "U15", minAge: 0, maxAge: 14 }, { label: "15+", minAge: 15, maxAge: 150 }] });
  vi.mocked(getAthletes).mockResolvedValue([
    buildAthlete({ id: 1, firstName: "Maya", dateOfBirth: "2012-01-02", gender: "Female" }),
    buildAthlete({ id: 2, firstName: "Jules", dateOfBirth: "2009-01-01", gender: "male" }),
    buildAthlete({ id: 3, firstName: "Archived", archived: true }),
    buildAthlete({ id: 4, firstName: "Assigned" }),
  ]);
  render(<AssignAthletesDialog event={{ ...sampleMeetProfile.events[0], eventDate: "2027-01-01" }} assignedIds={[4]} onAssigned={vi.fn()} onClose={vi.fn()} />);
  await screen.findByRole("checkbox", { name: /Maya/ });
  await user.selectOptions(screen.getByRole("combobox", { name: "Age group" }), "U15");
  await user.selectOptions(screen.getByRole("combobox", { name: "Gender" }), "female");
  expect(screen.queryByRole("checkbox", { name: /Jules|Archived|Assigned/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: /Maya/ }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Gender" }), "male");
  expect(screen.getByRole("button", { name: "Assign Selected (1)" })).toBeEnabled();
  expect(screen.getByText(/includes selections hidden by filters/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByRole("checkbox", { name: /Maya/ })).toBeChecked();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
});

// Numeric ranges remain useful when no club bands are configured; unknown DOBs stay visible by default.
it("filters numeric ages and search without configured bands", async () => {
  const user = userEvent.setup();
  vi.mocked(getAthletes).mockResolvedValue([
    buildAthlete({ id: 1, firstName: "Maya", dateOfBirth: "2012-01-02" }),
    buildAthlete({ id: 2, firstName: "Jules", dateOfBirth: "2009-01-01" }),
    buildAthlete({ id: 3, firstName: "Unknown", dateOfBirth: null }),
  ]);
  render(<AssignAthletesDialog event={{ ...sampleMeetProfile.events[0], eventDate: "2027-01-01" }} assignedIds={[]} onAssigned={vi.fn()} onClose={vi.fn()} />);
  await screen.findByRole("checkbox", { name: /Unknown/ });
  await user.type(screen.getByRole("spinbutton", { name: "Minimum age" }), "15");
  await user.type(screen.getByRole("spinbutton", { name: "Maximum age" }), "19");
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  expect(screen.getByRole("checkbox", { name: /Jules/ })).toBeVisible();
  await user.type(screen.getByRole("searchbox"), "Maya");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getAllByRole("checkbox")).toHaveLength(3);
});
