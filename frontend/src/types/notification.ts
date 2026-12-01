// In-app notifications (UC-14). Matches NotificationService.Item / Inbox in the backend.
export type NotificationFilter = "ALL" | "UNREAD";

export type AppNotification = {
  id: number;
  type: string;
  title: string;
  message: string;
  // Local page path chosen by the server for this recipient, e.g. "/meets/2" or "/portal".
  destination: string | null;
  createdAt: string;
  readAt: string | null;
};

export type NotificationList = {
  content: AppNotification[];
  unreadCount: number;
  totalElements: number;
  totalPages: number;
  page: number;
};
