import { useState } from "react";
import type { FormEvent } from "react";
import type { Meet } from "../types/meet";
import type { ProgramDay } from "../services/sprint4Service";
import { nextProgramDate } from "../utils/programSchedule";
import MeetDialog from "./MeetDialog";

type Props = { meet: Meet; days: ProgramDay[]; day?: ProgramDay; preferredDate?: string; disabled: boolean; onSave: (day: ProgramDay) => void; onClose: () => void };

// Validate dates before they enter the autosaved draft, including duplicate edits.
export default function ProgramDayDialog({ meet, days, day, preferredDate, disabled, onSave, onClose }: Props) {
  const [date, setDate] = useState(day?.date ?? preferredDate ?? nextProgramDate(meet, days) ?? meet.startDate ?? meet.meetDate);
  const [instructions, setInstructions] = useState(day?.instructions ?? "");
  const [error, setError] = useState("");
  // Keep invalid or repeated days in the dialog rather than failing a background save.
  function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    if (!date || date < (meet.startDate ?? meet.meetDate) || date > (meet.endDate ?? meet.startDate ?? meet.meetDate)) { setError("Choose a date within this meet's date range."); return; }
    if (days.some(existing => existing.id !== day?.id && existing.date === date)) { setError("A program day already exists for this date. Choose another date or edit that day."); return; }
    if (!day && days.length >= 100) { setError("A program can contain up to 100 days."); return; }
    onSave({ id: day?.id ?? crypto.randomUUID(), date, instructions: instructions.trim(), sessions: day?.sessions ?? [] });
  }
  return <MeetDialog title={day ? "Edit Program Day" : "Add Program Day"} busy={disabled} onClose={onClose}>
    <form className="meet-form program-dialog-form" onSubmit={submit}>
      <label className="meet-form-field">Date<input type="date" required min={meet.startDate ?? meet.meetDate} max={meet.endDate ?? meet.startDate ?? meet.meetDate} value={date} aria-invalid={Boolean(error)} aria-describedby={error ? "program-day-error" : undefined} onChange={e => { setDate(e.target.value); setError(""); }} /></label>
      <label className="meet-form-field">Daily instructions<textarea maxLength={10000} rows={4} placeholder="Anything athletes should know for this day…" value={instructions} onChange={e => setInstructions(e.target.value)} /></label>
      {error && <p id="program-day-error" className="auth-error" role="alert">{error}</p>}
      <div className="meet-dialog-actions"><button type="button" className="meets-button" disabled={disabled} onClick={onClose}>Cancel</button><button className="meets-button meets-button-primary" disabled={disabled}>Save Day</button></div>
    </form>
  </MeetDialog>;
}
