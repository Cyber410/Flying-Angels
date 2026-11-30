import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Meet } from "../types/meet";
import type { MeetEvent } from "../types/event";
import { loadDraft, saveDraft, publishProgram, rounds, roundLabel, notificationsChanged } from "../services/sprint4Service";
import type { ProgramContent, ProgramView, ProgramDay, ProgramSession } from "../services/sprint4Service";
import EventSelectionDialog from "./EventSelectionDialog";
import MeetDialog from "./MeetDialog";
import ProgramDisplay from "./ProgramDisplay";
import "./Sprint4.css";

type Props = { meet: Meet; events: MeetEvent[]; onCreated: (events: MeetEvent[]) => void };
const empty: ProgramContent = { instructions: "", days: [] };

export default function ProgramTab(props: Props) {
  const [loaded, setLoaded] = useState<ProgramView | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    loadDraft(props.meet.id, abort.signal).then(data => { if (!abort.signal.aborted) setLoaded(data); })
      .catch(failure => { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load program."); });
    return () => abort.abort();
  }, [props.meet.id, attempt]);
  if (error) return <div role="alert" className="auth-error">{error} <button className="meets-button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Try again</button></div>;
  if (!loaded) return <p role="status">Loading competition program…</p>;
  return <ProgramEditor key={`${props.meet.id}:${attempt}`} {...props} initial={loaded} />;
}

function ProgramEditor({ meet, events, onCreated, initial }: Props & { initial: ProgramView }) {
  const [content, setContent] = useState(initial.content ?? empty);
  const [status, setStatus] = useState("All changes saved");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [publishedRevision, setPublishedRevision] = useState(initial.publishedRevision);
  const [preview, setPreview] = useState<ProgramContent | null>(null);
  const [dayEditor, setDayEditor] = useState<ProgramDay | "new" | null>(null);
  const [sessionEditor, setSessionEditor] = useState<{ dayId: string; session?: ProgramSession } | null>(null);
  const [addEvent, setAddEvent] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; message: string; remove: () => void } | null>(null);
  const current = useRef(content);
  const revision = useRef(initial.revision);
  const edits = useRef(0);
  const saved = useRef(0);
  const running = useRef<Promise<ProgramView | null> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  // Serialize autosaves and drain edits made during an in-flight save using its returned revision.
  const flush = useCallback((): Promise<ProgramView | null> => {
    if (running.current) return running.current;
    const operation = async () => {
      let result: ProgramView | null = null;
      try {
        while (saved.current < edits.current) {
          const sequence = edits.current;
          if (mounted.current) { setStatus("Saving…"); setError(""); }
          result = await saveDraft(meet.id, revision.current, current.current);
          revision.current = result.revision;
          saved.current = sequence;
        }
        if (mounted.current) setStatus("All changes saved");
        return result;
      } catch (failure) {
        if (mounted.current) { setStatus("Changes not saved"); setError(failure instanceof Error ? failure.message : "Unable to save changes."); }
        throw failure;
      }
    };
    running.current = operation().finally(() => { running.current = null; });
    return running.current;
  }, [meet.id]);

  useEffect(() => {
    mounted.current = true;
    const leaving = (event: BeforeUnloadEvent) => { if (edits.current > saved.current) event.preventDefault(); };
    window.addEventListener("beforeunload", leaving);
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      // Finish queued changes when navigating to another screen before the debounce fires.
      void flush().catch(() => {});
      window.removeEventListener("beforeunload", leaving);
    };
  }, [flush]);

  function change(update: (previous: ProgramContent) => ProgramContent) {
    const next = update(current.current);
    current.current = next; edits.current++;
    setContent(next); setStatus("Unsaved changes");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush().catch(() => {}); }, 700);
  }
  async function review(publish: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await flush();
      if (publish) {
        const result = await publishProgram(meet.id, revision.current);
        setPublishedRevision(result.publishedRevision); setStatus("Program published"); notificationsChanged();
      } else setPreview(current.current);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to publish program."); }
    finally { setBusy(false); }
  }
  const disabled = busy || initial.cancelled || Boolean(meet.cancelled);

  return <section className="program-editor" aria-label="Competition program">
    <div className="sprint-section-heading"><div><h2>Competition Program</h2><p>Changes save as a draft. Athletes see the last published version.</p></div>
      <div className="sprint-actions"><button className="meets-button" disabled={disabled} onClick={() => void review(false)}>Preview</button><button className="meets-button meets-button-primary" disabled={disabled} onClick={() => void review(true)}>{busy ? "Please wait…" : publishedRevision ? "Republish" : "Publish"}</button></div></div>
    <p role="status" className="sprint-save-status">{disabled && initial.cancelled ? "Meet cancelled — program is read-only" : status}</p>
    {error && <div className="auth-error" role="alert">{error}<div className="sprint-actions"><button className="meets-button" disabled={busy} onClick={() => void flush().catch(() => {})}>Retry save</button><button className="meets-button" onClick={() => setConfirm({ title: "Reload saved draft?", message: "Your unsaved local changes will be discarded.", remove: () => window.location.reload() })}>Reload saved draft</button></div></div>}
    <fieldset disabled={disabled} className="program-fields">
      <label>General meet instructions<textarea maxLength={10000} rows={3} value={content.instructions ?? ""} onChange={event => change(previous => ({ ...previous, instructions: event.target.value }))} /></label>
      {content.days.map(day => <section key={day.id} className="sprint-card">
        <div className="sprint-section-heading"><h3>{day.date}</h3><div className="sprint-actions"><button className="meets-button" onClick={() => setDayEditor(day)}>Edit Day</button><button className="meets-button" onClick={() => setConfirm({ title: "Delete program day?", message: "All sessions and daily instructions for this day will be deleted from the draft.", remove: () => change(p => ({ ...p, days: p.days.filter(d => d.id !== day.id) })) })}>Delete Day</button></div></div>
        <p className="program-instructions">{day.instructions}</p>
        <ul className="program-sessions">{day.sessions.map(session => <li key={session.id}><div><strong>{session.eventName ?? events.find(event => event.id === session.eventId)?.name}</strong><p>{roundLabel(session.round)} · {session.startTbc ? "TBC" : session.startTime?.slice(0, 5)} · {session.location} {session.conditional && <span className="sprint-badge">Conditional</span>}</p></div><div className="sprint-actions"><button className="meets-button" onClick={() => setSessionEditor({ dayId: day.id, session })}>Edit Session</button><button className="meets-button" onClick={() => setConfirm({ title: "Delete session?", message: "This session will be removed from the draft.", remove: () => change(p => ({ ...p, days: p.days.map(d => d.id === day.id ? { ...d, sessions: d.sessions.filter(s => s.id !== session.id) } : d) })) })}>Delete Session</button></div></li>)}</ul>
        {!day.sessions.length && <p>No sessions yet.</p>}<button className="meets-button" onClick={() => setSessionEditor({ dayId: day.id })}>+ Add Session</button>
      </section>)}
      <button className="meets-button" onClick={() => setDayEditor("new")}>+ Add Day</button>
    </fieldset>
    {preview && <MeetDialog title="Program preview" onClose={() => setPreview(null)}><ProgramDisplay content={preview} /><button className="meets-button" onClick={() => setPreview(null)}>Close preview</button></MeetDialog>}
    {dayEditor && <DayDialog meet={meet} day={dayEditor === "new" ? undefined : dayEditor} onClose={() => setDayEditor(null)} onSave={day => { change(p => ({ ...p, days: [...p.days.filter(d => d.id !== day.id), day].sort((a, b) => a.date.localeCompare(b.date)) })); setDayEditor(null); }} />}
    {sessionEditor && <SessionDialog key={sessionEditor.session?.id ?? sessionEditor.dayId} hidden={addEvent} events={events} session={sessionEditor.session} onAddEvent={() => setAddEvent(true)} onClose={() => setSessionEditor(null)} onSave={session => { change(p => ({ ...p, days: p.days.map(d => d.id === sessionEditor.dayId ? { ...d, sessions: [...d.sessions.filter(s => s.id !== session.id), session] } : d) })); setSessionEditor(null); }} />}
    {addEvent && <EventSelectionDialog mode="add" meet={meet} existingEvents={events} onCreated={onCreated} onClose={() => setAddEvent(false)} />}
    {confirm && <MeetDialog title={confirm.title} onClose={() => setConfirm(null)}><p>{confirm.message}</p><div className="sprint-actions"><button className="meets-button" onClick={() => setConfirm(null)}>Cancel</button><button className="meets-button meets-button-primary" onClick={() => { confirm.remove(); setConfirm(null); }}>Confirm</button></div></MeetDialog>}
  </section>;
}

function DayDialog({ meet, day, onSave, onClose }: { meet: Meet; day?: ProgramDay; onSave: (day: ProgramDay) => void; onClose: () => void }) {
  const [date, setDate] = useState(day?.date ?? meet.startDate ?? meet.meetDate);
  const [instructions, setInstructions] = useState(day?.instructions ?? "");
  function submit(event: FormEvent) { event.preventDefault(); onSave({ id: day?.id ?? crypto.randomUUID(), date, instructions, sessions: day?.sessions ?? [] }); }
  return <MeetDialog title={day ? "Edit Program Day" : "Add Program Day"} onClose={onClose}><form className="auth-form" onSubmit={submit}><label>Date<input type="date" required min={meet.startDate ?? meet.meetDate} max={meet.endDate ?? meet.meetDate} value={date} onChange={e => setDate(e.target.value)} /></label><label>Daily instructions<textarea maxLength={10000} value={instructions} onChange={e => setInstructions(e.target.value)} /></label><div className="sprint-actions"><button type="button" className="meets-button" onClick={onClose}>Cancel</button><button className="meets-button meets-button-primary">Save Day</button></div></form></MeetDialog>;
}

function SessionDialog({ events, session, onSave, onClose, onAddEvent, hidden }: { events: MeetEvent[]; session?: ProgramSession; onSave: (session: ProgramSession) => void; onClose: () => void; onAddEvent: () => void; hidden: boolean }) {
  const [form, setForm] = useState<ProgramSession>(session ?? { id: crypto.randomUUID(), eventId: 0, categoryId: null, round: "HEAT", reportingTime: null, reportingTbc: true, startTime: null, startTbc: true, location: "", conditional: false });
  function field<K extends keyof ProgramSession>(key: K, value: ProgramSession[K]) { setForm(p => ({ ...p, [key]: value })); }
  if (hidden) return null;
  return <MeetDialog title={session ? "Edit Session" : "Add Session"} onClose={onClose}><form className="auth-form" onSubmit={event => { event.preventDefault(); const selected = events.find(e => e.id === form.eventId); if (selected) onSave({ ...form, categoryId: selected.category.id, eventName: selected.name, categoryName: selected.category.name }); }}>
    <label>Meet event<select required value={form.eventId || ""} onChange={e => field("eventId", Number(e.target.value))}><option value="">Select an event</option>{events.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
    <button type="button" className="meets-button" onClick={onAddEvent}>+ Add Event</button>
    <label>Category<input readOnly value={events.find(e => e.id === form.eventId)?.category.name ?? "Select a meet event"} /></label>
    <label>Round<select value={form.round} onChange={e => field("round", e.target.value as ProgramSession["round"])}>{rounds.map(round => <option key={round} value={round}>{roundLabel(round)}</option>)}</select></label>
    <div className="program-time-grid">{(["reporting", "start"] as const).map(kind => <div key={kind}><label>{kind === "reporting" ? "Reporting time" : "Start time"}<input type="time" required={!form[`${kind}Tbc`]} disabled={form[`${kind}Tbc`]} value={form[`${kind}Time`]?.slice(0, 5) ?? ""} onChange={e => field(`${kind}Time`, e.target.value || null)} /></label><label className="sprint-checkbox"><input type="checkbox" checked={form[`${kind}Tbc`]} onChange={e => setForm(p => ({ ...p, [`${kind}Tbc`]: e.target.checked, [`${kind}Time`]: e.target.checked ? null : p[`${kind}Time`] }))} />TBC</label></div>)}</div>
    <label>Location<input required maxLength={300} value={form.location} onChange={e => field("location", e.target.value)} /></label><label className="sprint-checkbox"><input type="checkbox" checked={form.conditional} onChange={e => field("conditional", e.target.checked)} />Conditional (depends on qualification)</label>
    <div className="sprint-actions"><button type="button" className="meets-button" onClick={onClose}>Cancel</button><button className="meets-button meets-button-primary">Save Session</button></div>
  </form></MeetDialog>;
}
