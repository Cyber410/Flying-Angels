import { apiFetch } from "./apiClient";
import { checkResponse } from "./apiResponse";

export const rounds = ["HEAT", "QUARTER_FINAL", "SEMI_FINAL", "FINAL", "QUALIFICATION", "TIMED_FINAL"] as const;
export type ProgramSession = {
  id: string; eventId: number; categoryId: number | null; eventName?: string; categoryName?: string;
  round: typeof rounds[number]; reportingTime: string | null; reportingTbc: boolean;
  startTime: string | null; startTbc: boolean; location: string; conditional: boolean;
};
export type ProgramDay = { id: string; date: string; instructions: string; sessions: ProgramSession[] };
export type ProgramContent = { instructions: string; days: ProgramDay[] };
export type ProgramView = { revision: number; publishedRevision: number; publishedAt: string | null; content: ProgramContent; cancelled: boolean };
export type NotificationItem = { id: number; type: string; title: string; message: string; destination: string; createdAt: string; readAt: string | null };
export type NotificationInbox = { content: NotificationItem[]; unreadCount: number; totalElements: number; totalPages: number; page: number };
export type DashboardMeet = { id: number; name: string; startDate: string; endDate: string; location: string | null; nominatedAthletes: number; pendingResponses: number; availabilityStatus: string | null; availabilityId: number | null };
export type DashboardSummary = {
  statistics: Record<string, number>; meets: DashboardMeet[]; actions: { title: string; destination: string }[];
  nextEvent: { meetId: number; meetName: string; date: string; session: ProgramSession } | null; allCaughtUp: boolean;
};

export async function sprintRequest<T>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await apiFetch(url, { method, signal, ...(body === undefined ? {} : {
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }) });
  await checkResponse(response, "This information could not be saved or loaded. Please try again.");
  if (response.status === 204) return undefined as T;
  return response.json();
}

export const loadDraft = (meetId: number, signal?: AbortSignal) => sprintRequest<ProgramView>(`/api/meets/${meetId}/program/draft`, "GET", undefined, signal);
export const saveDraft = (meetId: number, revision: number, content: ProgramContent) => sprintRequest<ProgramView>(`/api/meets/${meetId}/program/draft`, "PUT", { revision, content });
export const publishProgram = (meetId: number, revision: number) => sprintRequest<ProgramView>(`/api/meets/${meetId}/program/publish`, "POST", { revision });
export const loadPublished = (meetId: number, personal: boolean, signal?: AbortSignal) => sprintRequest<ProgramView>(`/api/portal/meets/${meetId}/${personal ? "schedule" : "program"}`, "GET", undefined, signal);
export const loadNotifications = (filter = "ALL", page = 0, size = 20, signal?: AbortSignal) => sprintRequest<NotificationInbox>(`/api/notifications?filter=${filter}&page=${page}&size=${size}`, "GET", undefined, signal);
export function notificationsChanged() { window.dispatchEvent(new Event("academy:notifications-updated")); }
export const markNotification = (id: number, read: boolean) => sprintRequest<NotificationItem>(`/api/notifications/${id}`, "PATCH", { read });
export const markAllNotifications = () => sprintRequest<void>("/api/notifications/read-all", "POST");
export const deleteNotification = (id: number) => sprintRequest<{ undoUntil: string }>(`/api/notifications/${id}`, "DELETE");
export const restoreNotification = (id: number) => sprintRequest<NotificationItem>(`/api/notifications/${id}/restore`, "POST");
export function timeLabel(time: string | null, tbc: boolean) { return tbc || !time ? "TBC" : time.slice(0, 5); }
export function roundLabel(round: string) { return round.toLowerCase().replaceAll("_", " ").replace(/^./, value => value.toUpperCase()); }
