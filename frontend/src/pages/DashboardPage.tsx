import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bell, CalendarDays, Check, CheckCheck, ChevronRight, ClipboardList, Clock3, FileUp, Flag, MapPin, Medal, Plus, ShieldCheck, Sparkles, UserRound, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "../auth/authContext";
import Header from "../components/header";
import NotificationFeed from "../components/NotificationFeed";
import { sprintRequest, timeLabel, roundLabel } from "../services/sprint4Service";
import type { DashboardSummary } from "../services/sprint4Service";
import { formatMeetDates } from "../utils/meetDate";
import "./DashboardPage.css";

const statStyles: Record<string, { icon: LucideIcon; tone: string }> = {
  "Total athletes": { icon: Users, tone: "orange" },
  "Upcoming meets": { icon: CalendarDays, tone: "blue" },
  "Nominated meets": { icon: CalendarDays, tone: "blue" },
  "Meet nominations": { icon: Users, tone: "orange" },
  "Pending responses": { icon: Clock3, tone: "amber" },
  "Unpublished programs": { icon: ClipboardList, tone: "purple" },
};

// Show a compact calendar tile without shifting the meet's local date.
function CalendarTile({ date }: { date: string }) {
  const value = new Date(`${date}T00:00:00`);
  return <div className="dashboard-calendar-tile" aria-hidden="true"><span>{value.toLocaleDateString("en-CA", { month: "short" })}</span><strong>{value.getDate()}</strong></div>;
}

// Present the existing role-scoped dashboard data with clear visual priorities.
export default function DashboardPage() {
  const auth = useAuth();
  const athlete = auth.session?.user?.role === "ATHLETE";
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const overview = useRef<HTMLDivElement>(null);
  const [minimumHeight, setMinimumHeight] = useState(240);
  // Reserve enough room for the complete first meet and scheduled event at any text size.
  useEffect(() => {
    const container = overview.current;
    if (!container || !summary) return;
    const measure = () => {
      const panels = [...container.querySelectorAll<HTMLElement>(".dashboard-panel")];
      const heights = panels.map(panel => {
        const heading = panel.querySelector<HTMLElement>(".dashboard-panel-heading");
        const content = panel.querySelector<HTMLElement>(".dashboard-meet-list > li, .dashboard-next-details");
        return (heading?.offsetHeight ?? 0) + (content?.scrollHeight ?? 0) + 2;
      });
      setMinimumHeight(Math.max(220, ...heights));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    container.querySelectorAll(".dashboard-panel-heading, .dashboard-meet-list > li:first-child, .dashboard-next-details > *").forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [summary]);
  // Load the same authorized summary endpoint and cancel requests when leaving.
  useEffect(() => {
    const abort = new AbortController();
    const route = athlete ? "/api/portal/dashboard" : `/api/dashboard/${auth.session?.user?.role === "ADMIN" ? "admin" : "coach"}`;
    sprintRequest<DashboardSummary>(route, "GET", undefined, abort.signal)
      .then(data => { if (!abort.signal.aborted) setSummary(data); })
      .catch(failure => { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load dashboard."); });
    return () => abort.abort();
  }, [athlete, auth.session?.user?.role, revision]);

  const shortcuts = [
    { permission: "MANAGE_ATHLETES", label: "Add Athlete", destination: "/athletes?action=add", icon: Users },
    { permission: "MANAGE_MEETS", label: "Create Meet", destination: "/meets?action=create", icon: Plus },
    { permission: "MANAGE_USERS", label: "Manage Users", destination: "/users", icon: ShieldCheck },
    { permission: "IMPORT", label: "Import CSV", destination: "/import", icon: FileUp },
    { permission: "MANAGE_RESULTS", label: "Record Results", destination: "/results", icon: Medal },
    { permission: "MANAGE_AVAILABILITY", label: "Review Availability", destination: "/availability", icon: CheckCheck },
  ].filter(action => auth.can(action.permission));
  const today = new Date();

  return <div className="dashboard-page"><Header /><main className={`sprint-container dashboard-home${summary && !error ? " dashboard-home-ready" : ""}`}>
    <section className="dashboard-welcome" aria-labelledby="dashboard-title">
      <div className="dashboard-welcome-copy"><p className="dashboard-role"><span className="dashboard-role-dot" />{auth.session?.user?.role.toLowerCase()} dashboard</p>
        <h1 id="dashboard-title">Welcome, {auth.session?.user?.name}</h1><p>Your upcoming meets, outstanding actions and academy updates.</p>
        <div className="dashboard-today"><CalendarDays size={16} aria-hidden="true" /><time dateTime={`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`}>{today.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</time></div>
      </div>
      <div className="dashboard-welcome-art" aria-hidden="true"><span className="dashboard-lane" /><span className="dashboard-lane" /><span className="dashboard-lane" /><div className="dashboard-flag"><Flag size={38} strokeWidth={1.7} /></div></div>
    </section>
    {error && <div role="alert" className="auth-error dashboard-error">{error} <button className="meets-button" onClick={() => { setError(""); setRevision(value => value + 1); }}>Retry dashboard</button></div>}
    {!summary && !error && <p role="status" className="dashboard-loading">Loading dashboard…</p>}
    {summary && <section className="dashboard-metrics" aria-label="Academy summary">{Object.entries(summary.statistics).map(([label, value]) => {
      const { icon: Icon, tone } = statStyles[label] ?? { icon: ClipboardList, tone: "orange" };
      return <article className={`dashboard-metric dashboard-tone-${tone}`} key={label}><div className="dashboard-metric-top"><span className="dashboard-icon-tile"><Icon size={23} aria-hidden="true" /></span><span className="dashboard-metric-label">{label}</span></div><strong className="dashboard-metric-value">{value.toLocaleString()}</strong></article>;
    })}</section>}
    <section className="dashboard-shortcuts-section" aria-labelledby="dashboard-shortcuts-title"><h2 id="dashboard-shortcuts-title"><Sparkles size={18} aria-hidden="true" />Quick actions</h2>
      <div className={`dashboard-shortcuts${athlete ? " dashboard-shortcuts-personal" : ""}`}>{shortcuts.map(({ label, destination, icon: Icon }) => <Link className="dashboard-shortcut" key={label} to={destination} state={destination === "/athletes?action=add" ? { fromDashboard: true } : undefined}><Icon size={20} aria-hidden="true" /><span>{label}</span><ChevronRight size={15} aria-hidden="true" /></Link>)}
        {athlete && <Link className="dashboard-shortcut" to="/portal/profile"><UserRound size={20} aria-hidden="true" /><span>My Profile</span><ChevronRight size={15} aria-hidden="true" /></Link>}
      </div>
    </section>
    {summary && <div className="dashboard-overview" ref={overview} style={{ "--overview-height": `${minimumHeight}px` } as CSSProperties}><div className={`dashboard-content-grid${athlete ? " dashboard-content-grid-personal" : ""}`}>
      <section className="dashboard-panel" aria-labelledby="dashboard-meets-title">
        <div className="dashboard-panel-heading"><div><span className="dashboard-section-kicker">Your calendar</span><h2 id="dashboard-meets-title"><CalendarDays size={21} aria-hidden="true" />Upcoming Meets</h2></div><Link className="dashboard-view-all" to={athlete ? "/portal" : "/meets"}>View all<ArrowRight size={16} aria-hidden="true" /></Link></div>
        {!summary.meets.length ? <div className="dashboard-empty"><span className="dashboard-empty-icon"><CalendarDays size={28} aria-hidden="true" /></span><p>{athlete ? "You have no upcoming nominated meets." : "No upcoming meets are available."}</p></div> : <ul className="dashboard-meet-list" tabIndex={0} aria-label="Upcoming meet details">{summary.meets.map(meet => <li key={meet.id}>
          <CalendarTile date={meet.startDate} /><div className="dashboard-meet-copy"><Link className="dashboard-meet-name" to={athlete ? `/portal/meets/${meet.id}/program` : `/meets/${meet.id}`}>{meet.name}</Link><p className="dashboard-meet-date">{formatMeetDates(meet.startDate, meet.endDate)}</p>
            {meet.location && <p className="dashboard-meet-location"><MapPin size={13} aria-hidden="true" />{meet.location}</p>}
            {athlete ? <span className={`dashboard-attendance dashboard-attendance-${meet.availabilityStatus?.toLowerCase()}`}>Availability: {meet.availabilityStatus?.toLowerCase().replaceAll("_", " ")}</span> : <div className="dashboard-meet-counts"><span><Users size={14} aria-hidden="true" />{meet.nominatedAthletes} nominated athletes</span><span className={meet.pendingResponses > 0 ? "dashboard-pending" : ""}><Clock3 size={14} aria-hidden="true" />{meet.pendingResponses} Pending responses</span></div>}
            {!athlete && <div className="dashboard-meet-actions"><Link to={`/meets/${meet.id}`}>Event assignments<ChevronRight size={13} aria-hidden="true" /></Link><Link to={`/meets/${meet.id}?tab=program`}>Edit Program<ChevronRight size={13} aria-hidden="true" /></Link></div>}
          </div></li>)}</ul>}
      </section>
      <div className="dashboard-side-column"><section className="dashboard-panel" aria-labelledby="dashboard-actions-title">
        <div className="dashboard-panel-heading"><div><span className="dashboard-section-kicker">Stay on track</span><h2 id="dashboard-actions-title"><ClipboardList size={21} aria-hidden="true" />Outstanding Actions</h2></div>{summary.actions.length > 0 && <span className="dashboard-action-count" aria-label={`${summary.actions.length} outstanding actions`}>{summary.actions.length}</span>}</div>
        {!summary.actions.length ? <div className="dashboard-caught-up" tabIndex={0} role="region" aria-label="Availability response status"><span className="dashboard-check-icon"><Check size={25} strokeWidth={2.5} aria-hidden="true" /></span><p>{athlete ? "All Caught Up" : "No outstanding actions."}</p>{athlete && <span>You have no pending availability responses at this time.</span>}</div> : <ul className="dashboard-action-list" tabIndex={0} aria-label="Outstanding action details">{summary.actions.map(action => <li key={action.destination}><Link to={action.destination}><span className="dashboard-action-dot" /><span>{action.title}</span><ArrowRight size={17} aria-hidden="true" /></Link></li>)}</ul>}
      </section>
      {athlete && <section className="dashboard-panel dashboard-next-event" aria-labelledby="dashboard-next-title"><div className="dashboard-panel-heading"><div><span className="dashboard-section-kicker">Up next</span><h2 id="dashboard-next-title"><Flag size={21} aria-hidden="true" />Next Scheduled Event</h2></div></div>
        {summary.nextEvent ? <div className="dashboard-next-details" tabIndex={0} role="region" aria-label="Next scheduled event details"><Link to={`/portal/meets/${summary.nextEvent.meetId}/program?view=schedule`}>{summary.nextEvent.session.eventName}</Link><p>{summary.nextEvent.meetName}</p><p>{formatMeetDates(summary.nextEvent.date)}</p><p className="dashboard-next-time"><Clock3 size={15} aria-hidden="true" />{roundLabel(summary.nextEvent.session.round)} · {timeLabel(summary.nextEvent.session.startTime, summary.nextEvent.session.startTbc)}</p><p className="dashboard-meet-location"><MapPin size={14} aria-hidden="true" />{summary.nextEvent.session.location}</p>{summary.nextEvent.session.conditional && <span className="sprint-badge">Conditional</span>}</div> : <div className="dashboard-empty dashboard-empty-compact"><Flag size={25} aria-hidden="true" /><p>No upcoming scheduled events are available.</p></div>}
      </section>}</div>
    </div></div>}
    <section className="dashboard-panel dashboard-updates"><div className="dashboard-panel-heading"><div><span className="dashboard-section-kicker">From your academy</span><h2><Bell size={21} aria-hidden="true" />Recent Notifications</h2></div><Link className="dashboard-view-all" to="/notifications">View All Notifications<ArrowRight size={16} aria-hidden="true" /></Link></div><NotificationFeed compact /></section>
  </main></div>;
}
