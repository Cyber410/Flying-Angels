import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Header from "../components/header";
import ProgramDisplay from "../components/ProgramDisplay";
import { loadPublished } from "../services/sprint4Service";
import type { ProgramView } from "../services/sprint4Service";

export default function PublishedProgramPage() {
  const { meetId } = useParams();
  const [params, setParams] = useSearchParams();
  const personal = params.get("view") === "schedule";
  const [view, setView] = useState<ProgramView | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    loadPublished(Number(meetId), personal, abort.signal).then(data => { if (!abort.signal.aborted) { setView(data); setLoading(false); } })
      .catch(failure => { if (!abort.signal.aborted) { setError(failure instanceof Error ? failure.message : "Program unavailable."); setLoading(false); } });
    return () => abort.abort();
  }, [meetId, personal, revision]);
  function changeView(mine: boolean) { if (mine === personal) return; setLoading(true); setError(""); setParams(mine ? { view: "schedule" } : {}); }
  return <div><Header /><main className="sprint-container"><Link to="/portal">‹ My Meets</Link><h1>Competition Program</h1><div className="sprint-actions" role="group" aria-label="Program view"><button className="meets-button" aria-pressed={!personal} onClick={() => changeView(false)}>Full Program</button><button className="meets-button" aria-pressed={personal} onClick={() => changeView(true)}>My Schedule</button></div>
    {loading ? <p role="status">Loading published program…</p> : error ? <div className="auth-error" role="alert">{error}<p>You can return to My Meets or try again.</p><button className="meets-button" onClick={() => { setError(""); setLoading(true); setRevision(value => value + 1); }}>Try again</button></div> : view && <>
      {view.cancelled && <p className="auth-error" role="status">This meet has been cancelled.</p>}
      <p>Published {view.publishedAt && new Date(view.publishedAt).toLocaleString()}</p>{personal && !view.content.days.length ? <p className="sprint-empty">No published sessions are assigned to you yet.</p> : <ProgramDisplay content={view.content} />}
    </>}
  </main></div>;
}
