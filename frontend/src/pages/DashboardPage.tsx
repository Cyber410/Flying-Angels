import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/authContext";
import Header from "../components/header";
import NotificationFeed from "../components/NotificationFeed";
import { sprintRequest, timeLabel, roundLabel } from "../services/sprint4Service";
import type { DashboardSummary } from "../services/sprint4Service";

export default function DashboardPage() {
  const auth = useAuth();
  const athlete = auth.session?.user?.role === "ATHLETE";
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const route = athlete ? "/api/portal/dashboard" : `/api/dashboard/${auth.session?.user?.role === "ADMIN" ? "admin" : "coach"}`;
    sprintRequest<DashboardSummary>(route, "GET", undefined, abort.signal).then(data => { if (!abort.signal.aborted) setSummary(data); })
      .catch(failure => { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load dashboard."); });
    return () => abort.abort();
  }, [athlete, auth.session?.user?.role, revision]);
  return <div><Header /><main className="sprint-container"><p className="sprint-eyebrow">{auth.session?.user?.role.toLowerCase()} dashboard</p><h1>Welcome, {auth.session?.user?.name}</h1><p>Your upcoming meets, outstanding actions and academy updates.</p>
    <div className="sprint-actions dashboard-quick-actions">
      {auth.can("MANAGE_ATHLETES") && <Link className="meets-button" to="/?action=add">Add Athlete</Link>}
      {auth.can("MANAGE_MEETS") && <Link className="meets-button" to="/meets?action=create">Create Meet</Link>}
      {auth.can("MANAGE_USERS") && <Link className="meets-button" to="/users">Manage Users</Link>}
      {auth.can("IMPORT") && <Link className="meets-button" to="/import">Import CSV</Link>}
      {auth.can("MANAGE_RESULTS") && <Link className="meets-button" to="/results">Record Results</Link>}
      {auth.can("MANAGE_AVAILABILITY") && <Link className="meets-button" to="/availability">Review Availability</Link>}
      {athlete && <Link className="meets-button" to="/portal/profile">My Profile</Link>}
    </div>
    {error && <div role="alert" className="auth-error">{error} <button className="meets-button" onClick={() => { setError(""); setRevision(value => value + 1); }}>Retry dashboard</button></div>}
    {!summary && !error && <p role="status">Loading dashboard…</p>}
    {summary && <><div className="dashboard-stats">{Object.entries(summary.statistics).map(([label, value]) => <article className="sprint-card" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
      <div className="dashboard-columns"><section className="sprint-card"><h2>Upcoming Meets</h2>{!summary.meets.length && <p>{athlete ? "You have no upcoming nominated meets." : "No upcoming meets are available."}</p>}<ul className="dashboard-meets">{summary.meets.map(meet => <li key={meet.id}><Link to={athlete ? `/portal/meets/${meet.id}/program` : `/meets/${meet.id}`}>{meet.name}</Link><p>{meet.startDate}{meet.endDate !== meet.startDate ? ` — ${meet.endDate}` : ""} · {meet.location}</p><p>{athlete ? `Availability: ${meet.availabilityStatus?.toLowerCase()}` : `${meet.nominatedAthletes} nominated athletes · ${meet.pendingResponses} Pending responses`}</p>{!athlete && <div className="sprint-actions"><Link to={`/meets/${meet.id}`}>Event assignments</Link><Link to={`/meets/${meet.id}?tab=program`}>Edit Program</Link></div>}</li>)}</ul></section>
      <section className="sprint-card"><h2>Outstanding Actions</h2>{!summary.actions.length ? <p>{athlete ? "All Caught Up" : "No outstanding actions."}</p> : <ul>{summary.actions.map(action => <li key={action.destination}><Link to={action.destination}>{action.title}</Link></li>)}</ul>}
      {athlete && <><h2>Next Scheduled Event</h2>{summary.nextEvent ? <div><Link to={`/portal/meets/${summary.nextEvent.meetId}/program?view=schedule`}>{summary.nextEvent.session.eventName}</Link><p>{summary.nextEvent.meetName} · {summary.nextEvent.date}</p><p>{roundLabel(summary.nextEvent.session.round)} · {timeLabel(summary.nextEvent.session.startTime, summary.nextEvent.session.startTbc)} · {summary.nextEvent.session.location}</p>{summary.nextEvent.session.conditional && <span className="sprint-badge">Conditional</span>}</div> : <p>No upcoming scheduled events are available.</p>}</>}
      </section></div></>}
    <section className="sprint-card"><div className="sprint-section-heading"><h2>Recent Notifications</h2><Link to="/notifications">View All Notifications</Link></div><NotificationFeed compact /></section>
  </main></div>;
}
