import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationsPage from "./NotificationsPage";
import {
  deleteNotification, getNotifications, markAllNotificationsRead, restoreNotification, setNotificationRead,
} from "../services/notificationService";
import { buildNotification, inbox } from "../test/notificationTestData";

vi.mock("../services/notificationService", async importOriginal => ({
  ...(await importOriginal<typeof import("../services/notificationService")>()),
  getNotifications: vi.fn(),
  setNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
  restoreNotification: vi.fn(),
}));

const unread = buildNotification({ id: 1, title: "Unread item" });
const read = buildNotification({ id: 2, title: "Read item", readAt: "2026-12-01T15:00:00Z" });

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.useRealTimers());

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/notifications"]}>
      <Routes>
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/meets/:meetId" element={<p>Meet page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Notifications page", () => {
  it("lists all notifications and switches to the Unread filter", async () => {
    vi.mocked(getNotifications)
      .mockResolvedValueOnce(inbox([unread, read], 1))
      .mockResolvedValueOnce(inbox([unread], 1));
    renderPage();

    expect(await screen.findByText("Unread item")).toBeInTheDocument();
    expect(screen.getByText("Read item")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Unread (1)" }));
    expect(await screen.findByText("Unread item")).toBeInTheDocument();
    expect(screen.queryByText("Read item")).not.toBeInTheDocument();
    expect(getNotifications).toHaveBeenLastCalledWith({ filter: "UNREAD", page: 0, size: 20 }, expect.anything());
  });

  it("says everything is read when the Unread filter is empty", async () => {
    vi.mocked(getNotifications)
      .mockResolvedValueOnce(inbox([read], 0))
      .mockResolvedValueOnce(inbox([], 0));
    renderPage();
    await screen.findByText("Read item");
    await userEvent.click(screen.getByRole("button", { name: "Unread" }));
    expect(await screen.findByText("All notifications have been read.")).toBeInTheDocument();
  });

  it("shows an empty state when there are no notifications", async () => {
    vi.mocked(getNotifications).mockResolvedValue(inbox([], 0));
    renderPage();
    expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
  });

  it("marks one notification read and unread", async () => {
    vi.mocked(getNotifications).mockResolvedValue(inbox([unread], 1));
    vi.mocked(setNotificationRead)
      .mockResolvedValueOnce({ ...unread, readAt: "2026-12-01T16:00:00Z" })
      .mockResolvedValueOnce(unread);
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: "Mark as read: Unread item" }));
    expect(setNotificationRead).toHaveBeenCalledWith(1, true);
    await userEvent.click(await screen.findByRole("button", { name: "Mark as unread: Unread item" }));
    expect(setNotificationRead).toHaveBeenLastCalledWith(1, false);
  });

  it("marks all as read", async () => {
    vi.mocked(getNotifications).mockResolvedValue(inbox([unread, read], 1));
    vi.mocked(markAllNotificationsRead).mockResolvedValue();
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));
    expect(markAllNotificationsRead).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Mark as unread: Unread item" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
  });

  it("opens a notification, marking it read, and goes to its meet", async () => {
    vi.mocked(getNotifications).mockResolvedValue(inbox([unread], 1));
    vi.mocked(setNotificationRead).mockResolvedValue({ ...unread, readAt: "2026-12-01T16:00:00Z" });
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: /^Nomination.*Unread item/ }));
    expect(setNotificationRead).toHaveBeenCalledWith(1, true);
    expect(await screen.findByText("Meet page")).toBeInTheDocument();
  });

  it("deletes at once and restores with Undo, keeping the read state", async () => {
    vi.mocked(getNotifications).mockResolvedValue(inbox([unread, read], 1));
    vi.mocked(deleteNotification).mockResolvedValue({ undoUntil: "2026-12-01T16:00:05Z" });
    vi.mocked(restoreNotification).mockResolvedValue({} as never);
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: "Delete: Read item" }));
    expect(screen.queryByText("Read item")).not.toBeInTheDocument();
    const toast = await screen.findByRole("status");
    await userEvent.click(within(toast).getByRole("button", { name: "Undo" }));

    expect(restoreNotification).toHaveBeenCalledWith(2);
    expect(await screen.findByText("Read item")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark as unread: Read item" })).toBeInTheDocument();
  });

  it("removes the Undo option after 5 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.mocked(getNotifications).mockResolvedValue(inbox([read], 0));
    vi.mocked(deleteNotification).mockResolvedValue({ undoUntil: "2026-12-01T16:00:05Z" });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Delete: Read item" }));
    expect(await screen.findByRole("button", { name: "Undo" })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(5_000); });
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.queryByText("Read item")).not.toBeInTheDocument();
    expect(restoreNotification).not.toHaveBeenCalled();
  });

  it("loads the next page", async () => {
    vi.mocked(getNotifications)
      .mockResolvedValueOnce(inbox([unread], 1, 2, 0))
      .mockResolvedValueOnce(inbox([read], 1, 2, 1));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Read item")).toBeInTheDocument();
    expect(getNotifications).toHaveBeenLastCalledWith({ filter: "ALL", page: 1, size: 20 });
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("puts a notification back if the delete fails", async () => {
    vi.mocked(getNotifications).mockResolvedValue(inbox([read], 0));
    vi.mocked(deleteNotification).mockRejectedValue(new Error("Unable to delete the notification."));
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: "Delete: Read item" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to delete the notification.");
    expect(screen.getByText("Read item")).toBeInTheDocument();
  });
});
