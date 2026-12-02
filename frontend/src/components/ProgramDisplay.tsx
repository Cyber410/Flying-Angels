import { ChevronDown, ClipboardList } from "lucide-react";
import type { ProgramContent } from "../services/sprint4Service";
import { orderedProgram, programDateLabel } from "../utils/programSchedule";
import ProgramSessionTable from "./ProgramSessionTable";
import "./Sprint4.css";
import "./Program.css";

// Read published snapshots or staff previews without exposing editing controls.
export default function ProgramDisplay({ content, showEmptyState = true }: { content: ProgramContent; showEmptyState?: boolean }) {
  const ordered = orderedProgram(content);
  return <div className="program-display program-readonly">
    {ordered.instructions && <details className="program-general-instructions" open><summary><ClipboardList size={17} aria-hidden="true" />General Instructions<ChevronDown size={16} aria-hidden="true" /></summary><p className="program-instructions">{ordered.instructions}</p></details>}
    {showEmptyState && !ordered.days.length && <p className="program-no-sessions">No program days are available.</p>}
    {ordered.days.map((day, index) => <details className="program-day" key={day.id} open={index === 0}>
      <summary><ChevronDown size={17} aria-hidden="true" /><span>Day {index + 1} — <time dateTime={day.date}>{programDateLabel(day.date)}</time></span><span className="program-day-count">{day.sessions.length} {day.sessions.length === 1 ? "session" : "sessions"}</span></summary>
      <div className="program-day-body">{day.instructions && <div className="program-day-instructions"><h4>Daily instructions</h4><p className="program-instructions">{day.instructions}</p></div>}
        {day.sessions.length ? <ProgramSessionTable sessions={day.sessions} label={`Sessions for ${programDateLabel(day.date)}`} /> : <p className="program-no-sessions">No sessions scheduled for this day.</p>}
      </div>
    </details>)}
  </div>;
}
