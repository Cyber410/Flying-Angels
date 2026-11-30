// Labels, times and destination pages for notifications.
import type { AppNotification, NotificationType } from "../types/notification";
import type { UserRole } from "../types/auth";

const TYPE_LABELS: Record<NotificationType, string> = {
  NOMINATION: "Nomination",
  PROGRAM_PUBLISHED: "Program published",
  ASSIGNMENT_CHANGED: "Events changed",
  MEET_CANCELLED: "Meet cancelled",
  AVAILABILITY_REMINDER: "Availability reminder",
  PARTICIPATION_REMINDER: "Participation reminder",
  STAFF_ALERT: "Staff alert",
};

export function notificationTypeLabel(type: NotificationType): string {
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

// Page to open for a notification, or null when there is nowhere to go.
export function notificationPath(notification: AppNotification, role: UserRole | undefined): string | null {
  const destination = notification.destination;
  if (!destination) return null;
  if (role === "ATHLETE") {
    // Athletes only have their portal pages.
    return "/portal";
  }
  if (destination.kind === "AVAILABILITY") return "/availability";
  return destination.meetId ? `/meets/${destination.meetId}` : null;
}

export function notificationsPagePath(role: UserRole | undefined): string {
  return role === "ATHLETE" ? "/portal/notifications" : "/notifications";
}
