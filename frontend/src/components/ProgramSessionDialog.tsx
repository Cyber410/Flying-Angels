import { useState } from "react";
import type { FormEvent } from "react";
import type { MeetEvent } from "../types/event";
import { rounds, roundLabel } from "../services/sprint4Service";
import type { ProgramSession } from "../services/sprint4Service";
import MeetDialog from "./MeetDialog";

type Props = { events: MeetEvent[]; form: ProgramSession; editing: boolean; hidden: boolean; disabled: boolean; onChange: (form: ProgramSession) => void; onSave: (form: ProgramSession) => void; onClose: () => void; onAddEvent: () => void };

// Parent-owned form state survives the existing Add Event workflow and its cancellation.
export default function ProgramSessionDialog({ events, form, editing, hidden, disabled, onChange, onSave, onClose, onAddEvent }: Props) {
  const [error, setError] = useState("");
  // Update only the chosen field and clear the prior form validation message.
  function field<K extends keyof ProgramSession>(key: K, value: ProgramSession[K]) { setError(""); onChange({ ...form, [key]: value }); }
  // Resolve event metadata from the current list and validate reporting/start times.
  function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    const selected = events.find(item => item.id === form.eventId);
    if (!selected || !form.location.trim()) { setError("Choose a meet event and enter a location."); return; }
    if ((!form.reportingTbc && !form.reportingTime) || (!form.startTbc && !form.startTime)) { setError("Enter each time or mark it TBC."); return; }
    if (!form.reportingTbc && !form.startTbc && form.reportingTime!.slice(0, 5) > form.startTime!.slice(0, 5)) { setError("Reporting time must be at or before the start time."); return; }
    onSave({ ...form, categoryId: selected.category.id, eventName: selected.name, categoryName: selected.category.name, location: form.location.trim() });
  }
  if (hidden) return null;
  return <MeetDialog title={editing ? "Edit Session" : "Add Session"} busy={disabled} onClose={onClose}>
    <form className="meet-form program-dialog-form" onSubmit={submit}>
      <div className="program-event-picker"><label className="meet-form-field">Meet event<select required value={form.eventId || ""} onChange={e => field("eventId", Number(e.target.value))}><option value="">Select an event</option>{events.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label><button type="button" className="meets-button" disabled={disabled} onClick={onAddEvent}>+ Add Event</button></div>
      {!events.length && <p className="program-help">Create the missing meet event with Add Event, then return here to schedule it.</p>}
      <label className="meet-form-field">Category<input readOnly value={events.find(event => event.id === form.eventId)?.category.name ?? "Select a meet event"} /></label>
      <label className="meet-form-field">Round<select value={form.round} onChange={e => field("round", e.target.value as ProgramSession["round"])}>{rounds.map(round => <option key={round} value={round}>{roundLabel(round)}</option>)}</select></label>
      <label className="program-checkbox"><input type="checkbox" checked={form.conditional} onChange={e => field("conditional", e.target.checked)} />Conditional — depends on qualification</label><p className="program-help">Conditional rounds are informational and excluded from participation reminders.</p>
      <div className="program-time-grid">{(["reporting", "start"] as const).map(kind => <div key={kind}><label className="meet-form-field">{kind === "reporting" ? "Reporting time" : "Start time"}<input type="time" required={!form[`${kind}Tbc`]} disabled={form[`${kind}Tbc`]} value={form[`${kind}Time`]?.slice(0, 5) ?? ""} onChange={e => field(`${kind}Time`, e.target.value || null)} /></label><label className="program-checkbox"><input type="checkbox" checked={form[`${kind}Tbc`]} onChange={e => { setError(""); onChange({ ...form, [`${kind}Tbc`]: e.target.checked, [`${kind}Time`]: e.target.checked ? null : form[`${kind}Time`] }); }} />TBC</label></div>)}</div>
      <label className="meet-form-field">Location<input required maxLength={300} placeholder="e.g. Main track" value={form.location} onChange={e => field("location", e.target.value)} /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="meet-dialog-actions"><button type="button" className="meets-button" disabled={disabled} onClick={onClose}>Cancel</button><button className="meets-button meets-button-primary" disabled={disabled}>Save Session</button></div>
    </form>
  </MeetDialog>;
}
