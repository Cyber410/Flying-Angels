import type { Meet } from "../types/meet";
import type { ProgramContent, ProgramDay, ProgramSession } from "../services/sprint4Service";

// Show a program date in the meet's calendar without UTC date shifts.
export function programDateLabel(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

// Present entered times consistently, retaining an explicit TBC label.
export function programTimeLabel(time: string | null, tbc: boolean) {
  if (tbc || !time) return "TBC";
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

// Order known start times first; stable ties retain the staff's existing order.
export function sortProgramSessions(sessions: ProgramSession[]) {
  const key = (session: ProgramSession) => session.startTbc || !session.startTime ? "99:99" : session.startTime;
  return [...sessions].sort((a, b) => key(a).localeCompare(key(b)));
}

// Keep days and sessions chronological without mutating server snapshots.
export function orderedProgram(content: ProgramContent): ProgramContent {
  return { ...content, days: [...content.days].sort((a, b) => a.date.localeCompare(b.date)).map(day => ({ ...day, sessions: sortProgramSessions(day.sessions) })) };
}

// Offer the first unused date inside the meet; a fully scheduled meet has no next date.
export function nextProgramDate(meet: Meet, days: ProgramDay[]) {
  const used = new Set(days.map(day => day.date));
  const last = meet.endDate ?? meet.startDate ?? meet.meetDate;
  let date = meet.startDate ?? meet.meetDate;
  while (date <= last) {
    if (!used.has(date)) return date;
    const next = new Date(`${date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    date = next.toISOString().slice(0, 10);
  }
  return null;
}
