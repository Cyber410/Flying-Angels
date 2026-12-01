// Full notification history with All/Unread filters, read controls and delete with Undo (UC-14).
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/header";
import { useOptionalAuth } from "../auth/authContext";
import {
  announceNotificationsChanged, deleteNotification, getNotifications, markAllNotificationsRead,
  restoreNotification, setNotificationRead,
} from "../services/notificationService";
import type { AppNotification, NotificationFilter } from "../types/notification";
import { notificationPath, notificationTime, notificationTypeLabel } from "../utils/notificationDisplay";
import "./AuthPages.css";
import "./UsersPage.css";
import "./NotificationsPage.css";

const UNDO_MS = 5_000;
const PAGE_SIZE = 20;

type Undo = { notification: AppNotification; index: number };

export default function NotificationsPage() {
  const role = useOptionalAuth()?.session?.user?.role;
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NotificationFilter>("ALL");
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [revision, setRevision] = useState(0);
  const undoTimer = useRef<number | undefined>(undefined);

  // Load the first page whenever the filter changes or a refresh is requested.
  useEffect(() => {
    const controller = new AbortController();
    getNotifications({ filter, limit: PAGE_SIZE }, controller.signal)
      .then(list => { if (!controller.signal.aborted) { setItems(list.items); setUnreadCount(list.unreadCount); setCursor(list.nextCursor); setLoading(false); } })
      .catch(failure => { if (!controller.signal.aborted) { setError(failure instanceof Error ? failure.message : "Unable to load notifications."); setLoading(false); } });
    return () => controller.abort();
  }, [filter, revision]);

  // Stop the Undo timer when the page closes.
  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  function reload(nextFilter: NotificationFilter = filter) {
    setLoading(true); setError(""); setFilter(nextFilter); setRevision(value => value + 1);
  }

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const list = await getNotifications({ filter, limit: PAGE_SIZE, cursor });
      setItems(current => [...current, ...list.items]); setCursor(list.nextCursor); setUnreadCount(list.unreadCount);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load more notifications.");
    } finally { setLoadingMore(false); }
  }

  // Opening an unread item marks it read; an already-read item stays read and the count does not change.
  async function open(notification: AppNotification) {
    if (!notification.readAt) await toggleRead(notification, true);
    const path = notificationPath(notification, role);
    if (!path) { setNotice("This item is no longer available."); return; }
    navigate(path);
  }

  async function toggleRead(notification: AppNotification, read: boolean) {
    setBusyId(notification.id); setNotice("");
    try {
      const updated = await setNotificationRead(notification.id, read);
      setItems(current => filter === "UNREAD" && read
        ? current.filter(item => item.id !== notification.id)
        : current.map(item => item.id === notification.id ? updated : item));
      setUnreadCount(count => Math.max(0, count + (read ? -1 : 1)));
      announceNotificationsChanged();
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : "Unable to update the notification.");
    } finally { setBusyId(null); }
  }

  async function markAll() {
    setNotice("");
    try {
      await markAllNotificationsRead();
      const now = new Date().toISOString();
      setItems(current => filter === "UNREAD" ? [] : current.map(item => item.readAt ? item : { ...item, readAt: now }));
      setUnreadCount(0);
      announceNotificationsChanged();
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : "Unable to mark all notifications as read.");
    }
  }

  // Remove at once, then offer Undo for 5 seconds. If the server refuses, put the item back.
  async function remove(notification: AppNotification) {
    const index = items.findIndex(item => item.id === notification.id);
    setNotice("");
    setItems(current => current.filter(item => item.id !== notification.id));
    if (!notification.readAt) setUnreadCount(count => Math.max(0, count - 1));
    try {
      await deleteNotification(notification.id);
      announceNotificationsChanged();
      window.clearTimeout(undoTimer.current);
      setUndo({ notification, index });
      undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
    } catch (failure) {
      setItems(current => insertAt(current, notification, index));
      if (!notification.readAt) setUnreadCount(count => count + 1);
      setNotice(failure instanceof Error ? failure.message : "Unable to delete the notification.");
    }
  }

  // Restore with its previous read/unread state.
  async function undoDelete() {
    if (!undo) return;
    const { notification, index } = undo;
    window.clearTimeout(undoTimer.current);
    setUndo(null);
    try {
      const restored = await restoreNotification(notification.id);
      if (filter === "ALL" || !restored.readAt) setItems(current => insertAt(current, restored, index));
      if (!restored.readAt) setUnreadCount(count => count + 1);
      announceNotificationsChanged();
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : "The notification can no longer be restored.");
    }
  }

  const emptyMessage = filter === "UNREAD" ? "All notifications read." : "You have no notifications.";

  return <div><Header /><main className="users-container">
    <div className="users-heading">
      <div><h1>Notifications</h1><p>Updates about your meets, programs and availability.</p></div>
      <button className="auth-button" disabled={unreadCount === 0 || loading} onClick={() => void markAll()}>Mark all as read</button>
    </div>

    <div className="notifications-filters" role="group" aria-label="Filter notifications">
      {(["ALL", "UNREAD"] as const).map(value => (
        <button key={value} type="button" className={`notifications-filter${filter === value ? " active" : ""}`}
          aria-pressed={filter === value} onClick={() => { if (filter !== value) reload(value); }}>
          {value === "ALL" ? "All" : `Unread${unreadCount ? ` (${unreadCount})` : ""}`}
        </button>
      ))}
    </div>

    {notice && <p className="auth-error" role="alert">{notice}</p>}

    {loading ? <p role="status">Loading notifications…</p>
      : error ? <div className="auth-error" role="alert">{error} <button className="auth-button" onClick={() => reload()}>Try again</button></div>
      : items.length === 0 ? <p className="users-empty notifications-empty">{emptyMessage}</p>
      : <ul className="notifications-list">
          {items.map(item => (
            <li key={item.id} className={`notifications-row${item.readAt ? "" : " unread"}`}>
              <button type="button" className="notifications-open" onClick={() => void open(item)}>
                <span className="notifications-type">{notificationTypeLabel(item.type)}{!item.readAt && <span className="visually-hidden"> (unread)</span>}</span>
                <span className="notifications-title">{item.title}</span>
                <span className="notifications-text">{item.message}</span>
                <span className="notifications-time">{notificationTime(item.createdAt)}</span>
              </button>
              <div className="notifications-actions">
                <button type="button" className="auth-button" disabled={busyId === item.id}
                  onClick={() => void toggleRead(item, !item.readAt)}
                  aria-label={`${item.readAt ? "Mark as unread" : "Mark as read"}: ${item.title}`}>
                  {item.readAt ? "Mark as unread" : "Mark as read"}
                </button>
                <button type="button" className="auth-button" disabled={busyId === item.id}
                  onClick={() => void remove(item)} aria-label={`Delete: ${item.title}`}>Delete</button>
              </div>
            </li>
          ))}
        </ul>}

    {!loading && !error && cursor && <div className="notifications-more">
      <button className="auth-button" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Loading…" : "Load more"}</button>
    </div>}

    {undo && <div className="notifications-undo" role="status">
      Notification deleted. <button type="button" className="auth-button" onClick={() => void undoDelete()}>Undo</button>
    </div>}
  </main></div>;
}

function insertAt(list: AppNotification[], item: AppNotification, index: number): AppNotification[] {
  if (list.some(existing => existing.id === item.id)) return list;
  const position = index < 0 ? 0 : Math.min(index, list.length);
  return [...list.slice(0, position), item, ...list.slice(position)];
import Header from "../components/header";
import NotificationFeed from "../components/NotificationFeed";

export default function NotificationsPage() {
  return <div><Header /><main className="sprint-container"><h1>Notifications</h1><p>Updates about your meets, programs and upcoming participation.</p><div className="sprint-card"><NotificationFeed /></div></main></div>;
}
