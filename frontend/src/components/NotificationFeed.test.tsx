import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import NotificationFeed from "./NotificationFeed";
import { loadNotifications, markNotification, deleteNotification, restoreNotification } from "../services/sprint4Service";
import type { NotificationInbox, NotificationItem } from "../services/sprint4Service";

vi.mock("../services/sprint4Service", async importOriginal => ({ ...await importOriginal<typeof import("../services/sprint4Service")>(), loadNotifications: vi.fn(), markNotification: vi.fn(), deleteNotification: vi.fn(), restoreNotification: vi.fn() }));
const item: NotificationItem = { id: 1, type: "NOMINATION", title: "Winter meet", message: "Review availability", destination: "/portal", createdAt: "2026-11-23T14:00:00Z", readAt: null };
const inbox: NotificationInbox = { content: [item], unreadCount: 1, totalElements: 1, totalPages: 1, page: 0 };
beforeEach(() => { vi.mocked(loadNotifications).mockReset().mockResolvedValue(inbox); vi.mocked(markNotification).mockReset().mockResolvedValue(item); vi.mocked(deleteNotification).mockReset(); vi.mocked(restoreNotification).mockReset(); });
afterEach(() => vi.useRealTimers());

it("sends the correct read and unread state rather than toggling it backwards", async () => {
  vi.mocked(loadNotifications).mockResolvedValueOnce(inbox).mockResolvedValue({ ...inbox, content: [{ ...item, readAt: item.createdAt }] });
  render(<MemoryRouter><NotificationFeed /></MemoryRouter>);
  fireEvent.click(await screen.findByText("Mark read"));
  fireEvent.click(await screen.findByText("Mark unread"));
  expect(markNotification).toHaveBeenNthCalledWith(1, 1, true);
  expect(markNotification).toHaveBeenNthCalledWith(2, 1, false);
});

it("removes immediately and offers Undo which restores the original notification", async () => {
  let resolveDelete!: (result: { undoUntil: string }) => void;
  vi.mocked(deleteNotification).mockImplementation(() => new Promise(resolve => { resolveDelete = resolve; }));
  vi.mocked(loadNotifications).mockResolvedValueOnce(inbox).mockResolvedValueOnce({ ...inbox, content: [], unreadCount: 0, totalElements: 0 }).mockResolvedValue(inbox);
  vi.mocked(restoreNotification).mockResolvedValue(item);
  render(<MemoryRouter><NotificationFeed /></MemoryRouter>);
  fireEvent.click(await screen.findByText("Delete"));
  expect(screen.queryByText("Winter meet")).not.toBeInTheDocument();
  await act(async () => resolveDelete({ undoUntil: new Date(Date.now() + 5000).toISOString() }));
  fireEvent.click(await screen.findByText("Undo"));
  expect(await screen.findByText("Winter meet")).toBeInTheDocument();
  expect(restoreNotification).toHaveBeenCalledWith(1);
});

it("removes the Undo option when its five-second window expires", async () => {
  vi.mocked(deleteNotification).mockImplementation(async () => ({ undoUntil: new Date(Date.now() + 5000).toISOString() }));
  vi.mocked(loadNotifications).mockResolvedValueOnce(inbox).mockResolvedValue({ ...inbox, content: [], unreadCount: 0, totalElements: 0 });
  render(<MemoryRouter><NotificationFeed /></MemoryRouter>);
  await screen.findByText("Delete");
  vi.useFakeTimers();
  await act(async () => fireEvent.click(screen.getByText("Delete")));
  expect(screen.getByText("Undo")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.queryByText("Undo")).not.toBeInTheDocument();
});

// Bell and inbox changes must also refresh the compact dashboard feed.
it("refreshes the dashboard feed when another notification view changes", async () => {
  render(<MemoryRouter><NotificationFeed compact /></MemoryRouter>);
  await screen.findByText("Winter meet");
  vi.mocked(loadNotifications).mockResolvedValue({ ...inbox, content: [], unreadCount: 0, totalElements: 0 });
  act(() => window.dispatchEvent(new Event("academy:notifications-updated")));
  expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
});
