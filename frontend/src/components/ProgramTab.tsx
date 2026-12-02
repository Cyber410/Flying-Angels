import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CalendarDays, CheckCircle2, ChevronDown, ClipboardList, Clock3, Eye, FileText, Pencil, Send, Trash2 } from "lucide-react";
import type { Meet } from "../types/meet";
import type { MeetEvent } from "../types/event";
import { loadDraft, saveDraft, publishProgram, notificationsChanged } from "../services/sprint4Service";
import type { ProgramContent, ProgramView, ProgramDay, ProgramSession } from "../services/sprint4Service";
import { nextProgramDate, orderedProgram, programDateLabel } from "../utils/programSchedule";
import EventSelectionDialog from "./EventSelectionDialog";
import MeetDialog from "./MeetDialog";
import ProgramDisplay from "./ProgramDisplay";
import ProgramDayDialog from "./ProgramDayDialog";
import ProgramSessionDialog from "./ProgramSessionDialog";
import ProgramSessionTable from "./ProgramSessionTable";
import "./Sprint4.css";
import "./Program.css";

type Props = { meet: Meet; events: MeetEvent[]; onCreated: (events: MeetEvent[]) => void };
type SessionEditor = { dayId: string; form: ProgramSession; editing: boolean };

// Key loaded data to its meet and retry so an older draft never appears for another meet.
export default function ProgramTab(props: Props) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ meetId: number; attempt: number; view?: ProgramView; error?: string } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    loadDraft(props.meet.id, abort.signal)
      .then(view => { if (!abort.signal.aborted) setResult({ meetId: props.meet.id, attempt, view }); })
      .catch(failure => { if (!abort.signal.aborted) setResult({ meetId: props.meet.id, attempt, error: failure instanceof Error ? failure.message : "Unable to load program." }); });
    return () => abort.abort();
  }, [props.meet.id, attempt]);
  if (result?.meetId !== props.meet.id || result.attempt !== attempt) return <p role="status">Loading competition program…</p>;
  if (result.error) return <div role="alert" className="auth-error">{result.error} <button className="meets-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>;
  return result.view ? <ProgramEditor key={`${props.meet.id}:${attempt}`} {...props} initial={result.view} /> : null;
}

// Edit a staff-only draft while keeping publication an explicit, separate action.
function ProgramEditor({ meet, events, onCreated, initial }: Props & { initial: ProgramView }) {
  const [content, setContent] = useState(() => orderedProgram(initial.content ?? { instructions: "", days: [] }));
  const [status, setStatus] = useState("All changes saved");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [draftRevision, setDraftRevision] = useState(initial.revision);
  const [publishedRevision, setPublishedRevision] = useState(initial.publishedRevision);
  const [publishedAt, setPublishedAt] = useState(initial.publishedAt);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [preview, setPreview] = useState<ProgramContent | null>(null);
  const [dayEditor, setDayEditor] = useState<ProgramDay | "new" | null>(null);
  const [sessionEditor, setSessionEditor] = useState<SessionEditor | null>(null);
  const [addEvent, setAddEvent] = useState(false);
  const [eventAwaitingDay, setEventAwaitingDay] = useState<MeetEvent | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; remove: () => void } | null>(null);
  const current = useRef(content);
  const revision = useRef(initial.revision);
  const edits = useRef(0);
  const saved = useRef(0);
  const running = useRef<Promise<ProgramView | null> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const createdForScheduling = useRef<MeetEvent | null>(null);
  const cancelled = initial.cancelled || Boolean(meet.cancelled);
  const disabled = busy || cancelled;

  // Serialize saves and drain any newer edits using the server's latest revision.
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
          if (mounted.current) { setDraftRevision(result.revision); setLastSavedAt(new Date()); }
        }
        if (mounted.current) { setStatus("All changes saved"); setUnsaved(false); }
        return result;
      } catch (failure) {
        if (mounted.current) { setStatus("Changes not saved"); setError(failure instanceof Error ? failure.message : "Unable to save changes."); }
        throw failure;
      }
    };
    running.current = operation().finally(() => { running.current = null; });
    return running.current;
  }, [meet.id]);

  // Finish queued saves on navigation and warn before closing with unsaved edits.
  useEffect(() => {
    mounted.current = true;
    const leaving = (event: BeforeUnloadEvent) => { if (edits.current > saved.current) event.preventDefault(); };
    window.addEventListener("beforeunload", leaving);
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      void flush().catch(() => {});
      window.removeEventListener("beforeunload", leaving);
    };
  }, [flush]);

  // Normalize valid edits and debounce draft persistence without touching publication.
  function change(update: (previous: ProgramContent) => ProgramContent) {
    if (disabled) return;
    const next = orderedProgram(update(current.current));
    current.current = next; edits.current++;
    setContent(next); setUnsaved(true); setStatus("Unsaved changes");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush().catch(() => {}); }, 700);
  }

  // Save all queued edits before previewing or explicitly publishing the draft.
  async function review(publish: boolean) {
    if (busy || publish && cancelled) return;
    setBusy(true); setError("");
    try {
      await flush();
      if (publish) {
        const result = await publishProgram(meet.id, revision.current);
        setPublishedRevision(result.publishedRevision); setPublishedAt(result.publishedAt);
        setStatus("Program published"); notificationsChanged();
      } else setPreview(current.current);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to publish program."); }
    finally { setBusy(false); }
  }

  // Start a session with optional newly created event metadata and a sensible location.
  function openSession(dayId: string, event?: MeetEvent, session?: ProgramSession) {
    setSessionEditor({ dayId, editing: Boolean(session), form: session ?? { id: crypto.randomUUID(), eventId: event?.id ?? 0, categoryId: event?.category.id ?? null, eventName: event?.name, categoryName: event?.category.name, round: "HEAT", reportingTime: null, reportingTbc: true, startTime: null, startTbc: true, location: event?.location ?? meet.location ?? "", conditional: false } });
  }

  // Refresh the meet's events and select a created event without losing other session fields.
  function eventsCreated(created: MeetEvent[]) {
    onCreated(created);
    if (!created.length) return;
    createdForScheduling.current = created[0];
    setSessionEditor(editor => editor ? { ...editor, form: { ...editor.form, eventId: created[0].id, categoryId: created[0].category.id, eventName: created[0].name, categoryName: created[0].category.name } } : editor);
  }

  // Return from event creation to the same editor, or select a day for a new session.
  function finishEventCreation() {
    setAddEvent(false);
    const event = createdForScheduling.current;
    createdForScheduling.current = null;
    if (sessionEditor || !event) return;
    const day = current.current.days.find(item => item.date === event.eventDate) ?? current.current.days[0];
    if (day) openSession(day.id, event);
    else { setEventAwaitingDay(event); setDayEditor("new"); }
  }

  // Insert or edit a day, then resume any new event waiting for its first program day.
  function saveDay(day: ProgramDay) {
    change(previous => ({ ...previous, days: [...previous.days.filter(item => item.id !== day.id), day] }));
    setDayEditor(null);
    if (eventAwaitingDay) { openSession(day.id, eventAwaitingDay); setEventAwaitingDay(null); }
  }

  const sessionCount = content.days.reduce((count, day) => count + day.sessions.length, 0);
  const publishable = sessionCount > 0;
  const nextDate = nextProgramDate(meet, content.days);
  const unpublished = !publishedRevision || draftRevision !== publishedRevision || unsaved;
  const SaveIcon = error ? AlertCircle : unsaved ? Clock3 : CheckCircle2;
  const badge = publishedRevision ? unpublished ? "Unpublished changes" : "Published" : "Draft";

  return <section className="program-editor program-workspace" aria-label="Competition program">
    <div className="program-toolbar"><div><p className="program-eyebrow">MEET PROGRAM</p><h2>Competition Program <span className={`program-status-badge ${!unpublished ? "published" : ""}`}>{badge}</span></h2><p>Build the daily schedule for {meet.name}.</p></div><div className="sprint-actions"><button className="meets-button" disabled={busy} onClick={() => void review(false)}><Eye size={16} aria-hidden="true" />Preview</button><button className="meets-button meets-button-primary" disabled={disabled || !publishable} onClick={() => void review(true)}><Send size={15} aria-hidden="true" />{busy ? "Please wait…" : publishedRevision ? "Republish" : "Publish"}</button></div></div>
    {cancelled && <p className="program-cancelled" role="status">Meet cancelled — program is read-only.</p>}
    {error && <div className="auth-error program-save-error" role="alert"><p>{error}</p><p>Your latest changes have not been confirmed as saved. Retry, or reload the saved draft if another editor changed it.</p><div className="sprint-actions"><button className="meets-button" disabled={busy || cancelled} onClick={() => void flush().catch(() => {})}>Retry save</button><button className="meets-button" onClick={() => setConfirm({ title: "Reload saved draft?", message: "Your unsaved changes will be discarded. The published version will not change.", remove: () => window.location.reload() })}>Reload saved draft</button></div></div>}
    <div className="program-layout"><div className="program-main-column">
      <section className="program-card program-instructions-card"><h3><ClipboardList size={18} aria-hidden="true" />General meet instructions</h3><label className="program-sr-only" htmlFor={`program-instructions-${meet.id}`}>General meet instructions</label><textarea id={`program-instructions-${meet.id}`} maxLength={10000} rows={3} disabled={disabled} placeholder="Arrival guidance, uniform requirements, warm-up details…" value={content.instructions ?? ""} onChange={event => change(previous => ({ ...previous, instructions: event.target.value }))} /><p className="program-help">Included in the published Full Program and My Schedule views.</p></section>
      <div className="program-days-heading"><h3>Program Days <span>{content.days.length} {content.days.length === 1 ? "day" : "days"} · {sessionCount} {sessionCount === 1 ? "session" : "sessions"}</span></h3><div className="sprint-actions"><button type="button" className="meets-button meets-button-primary" disabled={disabled || !nextDate || content.days.length >= 100} onClick={() => setDayEditor("new")}>+ Add Day</button><button type="button" className="meets-button" disabled={disabled} onClick={() => { createdForScheduling.current = null; setAddEvent(true); }}>+ Add Event</button></div></div>
      {!content.days.length && <div className="program-empty"><CalendarDays size={32} aria-hidden="true" /><h3>Build your competition program</h3><p>Add a program day, then schedule sessions using your meet's events.</p></div>}
      {content.days.map((day, index) => <details className="program-day" key={day.id} open={index === 0}>
        <summary><ChevronDown size={17} aria-hidden="true" /><span>Day {index + 1} — <time dateTime={day.date}>{programDateLabel(day.date)}</time></span><span className="program-day-count">{day.sessions.length} {day.sessions.length === 1 ? "session" : "sessions"}</span></summary>
        <div className="program-day-body"><div className="program-day-controls"><span className="program-help">{day.instructions ? "Daily instructions" : "No day-specific instructions added."}</span><div className="sprint-actions"><button className="meets-button" disabled={disabled} onClick={() => setDayEditor(day)}><Pencil size={13} aria-hidden="true" />Edit Day</button><button className="meets-button program-delete" disabled={disabled} onClick={() => setConfirm({ title: "Delete program day?", message: `Remove this day, its instructions and ${day.sessions.length} scheduled session(s) from the draft? Meet events and athlete assignments will remain intact.`, remove: () => change(previous => ({ ...previous, days: previous.days.filter(item => item.id !== day.id) })) })}><Trash2 size={13} aria-hidden="true" />Delete Day</button></div></div>
          {day.instructions && <p className="program-instructions program-day-instructions">{day.instructions}</p>}
          {day.sessions.length ? <ProgramSessionTable label={`Sessions for ${programDateLabel(day.date)}`} sessions={day.sessions.map(session => ({ ...session, eventName: session.eventName ?? events.find(event => event.id === session.eventId)?.name }))} disabled={disabled} onEdit={session => openSession(day.id, undefined, session)} onDelete={session => setConfirm({ title: "Delete session?", message: "Remove this session from the draft? The meet event and its athlete assignments will remain intact.", remove: () => change(previous => ({ ...previous, days: previous.days.map(item => item.id === day.id ? { ...item, sessions: item.sessions.filter(existing => existing.id !== session.id) } : item) })) })} /> : <p className="program-no-sessions">No sessions yet. Add an event session to start this day's schedule.</p>}
          <button className="meets-button program-add-session" disabled={disabled || day.sessions.length >= 500} onClick={() => openSession(day.id)}>+ Add Session</button>
        </div>
      </details>)}
    </div>
    <aside className="program-sidebar" aria-label="Program status and publishing"><section className="program-card"><h3>Program Status</h3><div className={`program-save-state ${error ? "failed" : unsaved ? "pending" : ""}`}><SaveIcon size={20} aria-hidden="true" /><div><p role="status">{status}</p>{lastSavedAt && <span>Last saved: {lastSavedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>}</div></div><p className="program-help">Edits autosave as a staff-only draft. Athletes keep seeing the last published program until you publish again.</p>{!publishable && <p className="program-publish-rule">Add at least one program day with one session before publishing. TBC times are allowed.</p>}</section>
      <section className="program-card"><h3><FileText size={17} aria-hidden="true" />Program Versions</h3><div className="program-version"><span className="program-version-icon"><Pencil size={16} aria-hidden="true" /></span><div><strong>Draft · revision {draftRevision}</strong><span>{unsaved ? "Changes waiting to save" : "Saved draft"}</span></div><span className="program-version-current">Current</span></div>{publishedRevision ? <div className="program-version"><span className="program-version-icon published"><CheckCircle2 size={17} aria-hidden="true" /></span><div><strong>Published · revision {publishedRevision}</strong><span>{publishedAt ? new Date(publishedAt).toLocaleString() : "Available to nominated athletes"}</span></div></div> : <p className="program-help">No published version yet.</p>}</section>
      <p className="program-sidebar-note"><Clock3 size={15} aria-hidden="true" />Conditional rounds stay visible in schedules but are excluded from participation reminders.</p>
    </aside></div>
    {preview && <MeetDialog title="Program preview" onClose={() => setPreview(null)}><div className="program-preview"><h3>{meet.name}</h3><p className="program-help">Draft preview — athletes will see this content only after publication.</p><ProgramDisplay content={preview} /></div><div className="meet-dialog-actions"><button className="meets-button" onClick={() => setPreview(null)}>Close preview</button></div></MeetDialog>}
    {dayEditor && <ProgramDayDialog meet={meet} days={content.days} day={dayEditor === "new" ? undefined : dayEditor} preferredDate={eventAwaitingDay?.eventDate} disabled={disabled} onClose={() => { setDayEditor(null); setEventAwaitingDay(null); }} onSave={saveDay} />}
    {sessionEditor && <ProgramSessionDialog events={events} form={sessionEditor.form} editing={sessionEditor.editing} hidden={addEvent} disabled={disabled} onChange={form => setSessionEditor(editor => editor ? { ...editor, form } : editor)} onAddEvent={() => { createdForScheduling.current = null; setAddEvent(true); }} onClose={() => setSessionEditor(null)} onSave={session => { change(previous => ({ ...previous, days: previous.days.map(day => day.id === sessionEditor.dayId ? { ...day, sessions: [...day.sessions.filter(existing => existing.id !== session.id), session] } : day) })); setSessionEditor(null); }} />}
    {addEvent && <EventSelectionDialog mode="add" meet={meet} existingEvents={events} onCreated={eventsCreated} onClose={finishEventCreation} />}
    {confirm && <MeetDialog title={confirm.title} busy={busy} onClose={() => setConfirm(null)}><p>{confirm.message}</p><div className="meet-dialog-actions"><button className="meets-button" onClick={() => setConfirm(null)}>Cancel</button><button className="meets-button meets-button-primary" onClick={() => { confirm.remove(); setConfirm(null); }}>Confirm</button></div></MeetDialog>}
  </section>;
}
