import { Pencil, Trash2 } from "lucide-react";
import { roundLabel } from "../services/sprint4Service";
import type { ProgramSession } from "../services/sprint4Service";
import { programTimeLabel, sortProgramSessions } from "../utils/programSchedule";
import "./Program.css";

type Props = { sessions: ProgramSession[]; label: string; disabled?: boolean; onEdit?: (session: ProgramSession) => void; onDelete?: (session: ProgramSession) => void };

// Reuse the same readable schedule for staff previews and published athlete views.
export default function ProgramSessionTable({ sessions, label, disabled, onEdit, onDelete }: Props) {
  const editable = Boolean(onEdit || onDelete);
  return <div className="program-table-wrap"><table className="program-table">
    <caption className="program-sr-only">{label}</caption>
    <thead><tr><th scope="col">Event</th><th scope="col">Round</th><th scope="col">Report</th><th scope="col">Start</th><th scope="col">Location</th>{editable && <th scope="col">Actions</th>}</tr></thead>
    <tbody>{sortProgramSessions(sessions).map(session => {
      const name = session.eventName || session.categoryName || "Meet event";
      return <tr key={session.id}><th scope="row"><strong>{name}</strong>{session.categoryName && session.categoryName !== name && <span className="program-category-name">{session.categoryName}</span>}</th>
        <td data-label="Round"><span>{roundLabel(session.round)}</span>{session.conditional && <span className="program-conditional">Conditional</span>}</td>
        <td data-label="Report"><span className="program-time-value">{programTimeLabel(session.reportingTime, session.reportingTbc)}</span></td>
        <td data-label="Start"><span className="program-time-value">{programTimeLabel(session.startTime, session.startTbc)}</span></td>
        <td data-label="Location">{session.location}</td>
        {editable && <td className="program-session-actions">{onEdit && <button type="button" className="program-icon-button" title="Edit Session" aria-label={`Edit ${name} ${roundLabel(session.round)}`} disabled={disabled} onClick={() => onEdit(session)}><Pencil size={15} aria-hidden="true" /></button>}{onDelete && <button type="button" className="program-icon-button program-delete" title="Delete Session" aria-label={`Delete ${name} ${roundLabel(session.round)}`} disabled={disabled} onClick={() => onDelete(session)}><Trash2 size={15} aria-hidden="true" /></button>}</td>}
      </tr>;
    })}</tbody>
  </table></div>;
}
