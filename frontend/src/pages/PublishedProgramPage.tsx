import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CalendarDays, ChevronLeft, MapPin } from "lucide-react";
import Header from "../components/header";
import ProgramDisplay from "../components/ProgramDisplay";
import { loadPublished, sprintRequest } from "../services/sprint4Service";
import type { ProgramView } from "../services/sprint4Service";
import type { AvailabilityRequest } from "../services/availabilityService";
import { formatMeetDates } from "../utils/meetDate";
import "../components/Program.css";

type MeetInfo = Pick<AvailabilityRequest, "meetName" | "startDate" | "endDate" | "location">;
type Loaded = { key: string; view?: ProgramView; meet?: MeetInfo; error?: string };

// Load only the signed-in athlete's nominated meet and published program or schedule.
export default function PublishedProgramPage() {
  const { meetId } = useParams();
  const [params, setParams] = useSearchParams();
  const personal = params.get("view") === "schedule";
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const key = `${meetId}:${personal}:${revision}`;
  // Key responses to the current view so history navigation cannot display a stale full program.
  useEffect(() => {
    const abort = new AbortController();
    Promise.all([loadPublished(Number(meetId), personal, abort.signal), sprintRequest<MeetInfo>(`/api/portal/meets/${meetId}`, "GET", undefined, abort.signal)])
      .then(([view, meet]) => { if (!abort.signal.aborted) setResult({ key, view, meet }); })
      .catch(failure => { if (!abort.signal.aborted) setResult({ key, error: failure instanceof Error ? failure.message : "Program unavailable." }); });
    return () => abort.abort();
  }, [meetId, personal, key]);
  // Switch published views while preserving any unrelated URL context.
  function changeView(mine: boolean) {
    if (mine === personal) return;
    setParams(previous => { const next = new URLSearchParams(previous); if (mine) next.set("view", "schedule"); else next.delete("view"); return next; });
  }
  const loaded = result?.key === key ? result : null;
  const view = loaded?.view;
  return <div><Header /><main className="sprint-container published-program-page">
    <Link className="program-back-link" to="/portal"><ChevronLeft size={16} aria-hidden="true" />My Meets</Link>
    <div className="program-page-heading"><p className="program-eyebrow">COMPETITION PROGRAM</p><h1>{loaded?.meet?.meetName ?? "Competition Program"}</h1>{loaded?.meet && <p className="program-meet-meta"><CalendarDays size={15} aria-hidden="true" />{formatMeetDates(loaded.meet.startDate, loaded.meet.endDate)}{loaded.meet.location && <><MapPin size={15} aria-hidden="true" />{loaded.meet.location}</>}</p>}</div>
    <div className="program-view-switch" role="group" aria-label="Program view"><button className={personal ? "" : "active"} aria-pressed={!personal} onClick={() => changeView(false)}>Full Program</button><button className={personal ? "active" : ""} aria-pressed={personal} onClick={() => changeView(true)}>My Schedule</button></div>
    {!loaded ? <p className="program-no-sessions" role="status">Loading published program…</p> : loaded.error ? <div className="auth-error" role="alert">{loaded.error}<p>You can return to My Meets or try again. Drafts are never shown here.</p><button className="meets-button" onClick={() => setRevision(value => value + 1)}>Try again</button></div> : view && <>
      {view.cancelled && <p className="program-cancelled" role="status">This meet has been cancelled.</p>}
      <div className="program-published-meta"><span className="program-status-badge published">Published</span><span>Revision {view.publishedRevision}{view.publishedAt && ` · ${new Date(view.publishedAt).toLocaleString()}`}</span></div>
      {personal && <p className="program-view-description">Your assigned event sessions. Conditional rounds depend on qualification.</p>}
      {personal && !view.content.days.length && <div className="program-empty"><CalendarDays size={30} aria-hidden="true" /><h2>No sessions assigned yet</h2><p>No published sessions are assigned to you yet. You can still view the Full Program.</p><button className="meets-button" onClick={() => changeView(false)}>View Full Program</button></div>}
      {personal && !view.content.days.length ? view.content.instructions && <ProgramDisplay content={{ ...view.content, days: [] }} showEmptyState={false} /> : <ProgramDisplay content={view.content} />}
    </>}
  </main></div>;
}
