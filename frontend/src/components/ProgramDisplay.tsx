import { roundLabel, timeLabel } from "../services/sprint4Service";
import type { ProgramContent } from "../services/sprint4Service";
import "./Sprint4.css";

export default function ProgramDisplay({ content }: { content: ProgramContent }) {
  return <div className="program-display">
    {content.instructions && <p className="program-instructions">{content.instructions}</p>}
    {!content.days.length && <p>No program days are available.</p>}
    {content.days.map(day => <section className="sprint-card" key={day.id}>
      <h3><time dateTime={day.date}>{day.date}</time></h3>
      {day.instructions && <p className="program-instructions">{day.instructions}</p>}
      {!day.sessions.length && <p>No sessions scheduled for this day.</p>}
      <ul className="program-sessions">{day.sessions.map(session => <li key={session.id}>
        <div><strong>{session.eventName || session.categoryName}</strong><p>{session.categoryName} · {roundLabel(session.round)} {session.conditional && <span className="sprint-badge">Conditional</span>}</p></div>
        <dl><div><dt>Report</dt><dd>{timeLabel(session.reportingTime, session.reportingTbc)}</dd></div><div><dt>Start</dt><dd>{timeLabel(session.startTime, session.startTbc)}</dd></div><div><dt>Location</dt><dd>{session.location}</dd></div></dl>
      </li>)}</ul>
    </section>)}
  </div>;
}
