// In-app notifications (UC-14). Matches the API in docs/diagrams/15-in-app-notifications.svg.
export type NotificationType =
  | "NOMINATION"
  | "PROGRAM_PUBLISHED"
  | "ASSIGNMENT_CHANGED"
  | "MEET_CANCELLED"
  | "AVAILABILITY_REMINDER"
  | "PARTICIPATION_REMINDER"
  | "STAFF_ALERT";

export type NotificationFilter = "ALL" | "UNREAD";

// Where a notification leads. The page is chosen by the frontend for the user's role.
export type NotificationDestination = {
  kind: "MEET" | "PROGRAM" | "AVAILABILITY" | "SCHEDULE";
  meetId: number | null;
};

export type AppNotification = {
  id: number;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  destination: NotificationDestination | null;
};

export type NotificationList = {
  items: AppNotification[];
  unreadCount: number;
  nextCursor: string | null;
};
