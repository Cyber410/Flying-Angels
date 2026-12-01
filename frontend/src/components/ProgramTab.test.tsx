import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProgramTab from "./ProgramTab";
import { loadDraft, saveDraft } from "../services/sprint4Service";
import type { ProgramView } from "../services/sprint4Service";
import type { MeetEvent } from "../types/event";

vi.mock("../services/sprint4Service", async importOriginal => ({ ...await importOriginal<typeof import("../services/sprint4Service")>(), loadDraft: vi.fn(), saveDraft: vi.fn(), publishProgram: vi.fn() }));
vi.mock("./EventSelectionDialog", () => ({ default: ({ onClose }: { onClose: () => void }) => <div role="dialog" aria-label="Existing Events workflow"><button onClick={onClose}>Cancel event creation</button></div> }));

const meet = { id: 1, name: "Winter Meet", meetDate: "2026-11-25", endDate: "2026-11-26", location: "Track", externalUrl: null, eventCount: 1 };
const events: MeetEvent[] = [{ id: 2, name: "100m", meetId: 1, meetName: meet.name, eventDate: meet.meetDate, location: "Track", eventType: null, externalUrl: null, category: { id: 3, name: "100M", rankingOrder: "ASC" }, rankingOrder: "ASC", participantCount: 1 }];
const initial: ProgramView = { revision: 0, publishedRevision: 0, publishedAt: null, cancelled: false, content: { instructions: "", days: [{ id: "day", date: meet.meetDate, instructions: "", sessions: [] }] } };

beforeEach(() => { vi.mocked(loadDraft).mockResolvedValue(structuredClone(initial)); vi.mocked(saveDraft).mockReset(); });
afterEach(() => vi.useRealTimers());

describe("Program draft editor", () => {
  it("serializes overlapping autosaves using the server revision without losing newer input", async () => {
    let resolveFirst!: (view: ProgramView) => void;
    vi.mocked(saveDraft).mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ ...initial, revision: 2 });
    render(<ProgramTab meet={meet} events={events} onCreated={vi.fn()} />);
    const instructions = await screen.findByLabelText("General meet instructions");
    vi.useFakeTimers();
    fireEvent.change(instructions, { target: { value: "First edit" } });
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(saveDraft).toHaveBeenCalledTimes(1);
    fireEvent.change(instructions, { target: { value: "Second edit during save" } });
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(saveDraft).toHaveBeenCalledTimes(1);
    await act(async () => resolveFirst({ ...initial, revision: 1 }));
    expect(saveDraft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(saveDraft).mock.calls[0][1]).toBe(0);
    expect(vi.mocked(saveDraft).mock.calls[1][1]).toBe(1);
    expect(vi.mocked(saveDraft).mock.calls[1][2].instructions).toBe("Second edit during save");
    expect(instructions).toHaveValue("Second edit during save");
    expect(screen.getByText("All changes saved")).toBeInTheDocument();
  });

  it("returns from cancelled event creation with the session fields preserved", async () => {
    render(<ProgramTab meet={meet} events={events} onCreated={vi.fn()} />);
    fireEvent.click(await screen.findByText("+ Add Session"));
    fireEvent.change(screen.getByLabelText("Meet event"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Location"), { target: { value: "East track" } });
    fireEvent.change(screen.getByLabelText("Round"), { target: { value: "FINAL" } });
    fireEvent.click(screen.getByText("+ Add Event"));
    expect(screen.queryByLabelText("Location")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Cancel event creation"));
    expect(screen.getByLabelText("Location")).toHaveValue("East track");
    expect(screen.getByLabelText("Round")).toHaveValue("FINAL");
    expect(screen.getByLabelText("Meet event")).toHaveValue("2");
  });

  it("keeps a day on cancelled deletion and removes it only after confirmation", async () => {
    render(<ProgramTab meet={meet} events={events} onCreated={vi.fn()} />);
    fireEvent.click(await screen.findByText("Delete Day"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByText(meet.meetDate)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Delete Day"));
    fireEvent.click(screen.getByText("Confirm"));
    expect(screen.queryByText(meet.meetDate)).not.toBeInTheDocument();
  });

  it("shows unsaved feedback and retries after a failed automatic save", async () => {
    vi.mocked(saveDraft).mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValueOnce({ ...initial, revision: 1 });
    render(<ProgramTab meet={meet} events={events} onCreated={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText("General meet instructions"), { target: { value: "Keep this unsaved input" } });
    await screen.findByText("Changes not saved");
    expect(screen.getByLabelText("General meet instructions")).toHaveValue("Keep this unsaved input");
    fireEvent.click(screen.getByText("Retry save"));
    await waitFor(() => expect(screen.getByText("All changes saved")).toBeInTheDocument());
    expect(saveDraft).toHaveBeenCalledTimes(2);
  });

  it("saves queued edits when leaving before the autosave delay finishes", async () => {
    vi.mocked(saveDraft).mockResolvedValue({ ...initial, revision: 1 });
    const view = render(<ProgramTab meet={meet} events={events} onCreated={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText("General meet instructions"), { target: { value: "Save before leaving" } });
    view.unmount();
    expect(saveDraft).toHaveBeenCalledWith(1, 0, expect.objectContaining({ instructions: "Save before leaving" }));
  });
});
