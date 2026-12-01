// Labels, times and safe destinations for notifications.
import type { AppNotification } from "../types/notification";

const TYPE_LABELS: Record<string, string> = {
  NOMINATION: "Nomination",
  PROGRAM_PUBLISHED: "Program published",
  ASSIGNMENT_CHANGED: "Events changed",
  MEET_CANCELLED: "Meet cancelled",
  AVAILABILITY_REMINDER: "Availability reminder",
  AVAILABILITY_RESPONSE: "Availability response",
  PARTICIPATION_REMINDER: "Participation reminder",
};

export function notificationTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? "Notification";
}

// Short Toronto-time timestamp, e.g. "Dec 8, 9:00 a.m.".
export function notificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-CA", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Toronto",
  });
}

// The server picks the page for the recipient's role. Only local app paths are followed,
// and the destination page still checks access itself.
export function notificationPath(notification: AppNotification): string | null {
  const path = notification.destination;
  if (!path || !path.startsWith("/") || path.startsWith("//")) return null;
  return path;
}

export const NOTIFICATIONS_PAGE = "/notifications";
