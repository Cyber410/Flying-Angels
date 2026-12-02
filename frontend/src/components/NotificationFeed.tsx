import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { loadNotifications, markNotification, markAllNotifications, deleteNotification, restoreNotification, notificationsChanged } from "../services/sprint4Service";
import { NOTIFICATIONS_CHANGED } from "../services/notificationService";
import type { NotificationInbox, NotificationItem } from "../services/sprint4Service";
import "./Sprint4.css";

export default function NotificationFeed({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate();
  const [inbox, setInbox] = useState<NotificationInbox | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<{ id: number; until: number } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    loadNotifications(filter, page, compact ? 5 : 20, abort.signal)
      .then(data => { if (!abort.signal.aborted) { setInbox(data); setLoading(false); } })
      .catch(failure => { if (!abort.signal.aborted) { setError(failure instanceof Error ? failure.message : "Unable to load notifications."); setLoading(false); } });
    return () => abort.abort();
  }, [compact, filter, page, revision]);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), Math.max(0, undo.until - Date.now()));
    return () => clearTimeout(timer);
  }, [undo]);

  // Refresh dashboard items when the bell or inbox changes their read/delete state.
  useEffect(() => {
    const updated = () => setRevision(value => value + 1);
    window.addEventListener(NOTIFICATIONS_CHANGED, updated);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, updated);
  }, []);

  function refresh() { setError(""); setRevision(value => value + 1); notificationsChanged(); }
  async function mutate(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to update notification."); setRevision(value => value + 1); }
    finally { setBusy(false); }
  }
  async function open(item: NotificationItem) {
    await mutate(async () => {
      await markNotification(item.id, true);
      // Only server-produced local paths are allowed; destination pages reauthorize their reads.
      if (!item.destination.startsWith("/") || item.destination.startsWith("//")) throw new Error("This notification's destination is unavailable.");
      navigate(item.destination);
    });
  }
  async function remove(item: NotificationItem) {
    if (busy) return;
    setInbox(previous => previous && ({ ...previous, content: previous.content.filter(n => n.id !== item.id), unreadCount: Math.max(0, previous.unreadCount - (item.readAt ? 0 : 1)) }));
    await mutate(async () => {
      const result = await deleteNotification(item.id);
      setUndo({ id: item.id, until: Math.min(Date.now() + 5000, Date.parse(result.undoUntil)) });
    });
  }

  return <section aria-label={compact ? "Recent notifications" : "Notification history"}>
    {!compact && <div className="sprint-section-heading"><div className="sprint-actions" role="group" aria-label="Notification filter">{["ALL", "UNREAD"].map(value => <button className={`meets-button ${filter === value ? "meets-button-primary" : ""}`} key={value} aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(0); setLoading(true); setError(""); }}>{value === "ALL" ? "All" : "Unread"}</button>)}</div><button className="meets-button" disabled={busy || !inbox?.unreadCount} onClick={() => void mutate(markAllNotifications)}>Mark All as Read</button></div>}
    {error && <div className="auth-error" role="alert">{error} <button className="meets-button" onClick={refresh}>Try again</button></div>}
    {loading ? <p role="status">Loading notifications…</p> : <>
      {!inbox?.content.length && <p className="sprint-empty">{filter === "UNREAD" ? "All notifications have been read." : "No notifications yet."}</p>}
      <ul className="notification-list">{inbox?.content.map(item => <li className={item.readAt ? "" : "notification-unread"} key={item.id}>
        <button className="notification-open" disabled={busy} onClick={() => void open(item)}><span className="sprint-badge">{item.type.toLowerCase().replaceAll("_", " ")}</span><strong>{item.title}</strong><span>{item.message}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>{!item.readAt && <span className="notification-indicator">Unread</span>}</button>
        {!compact && <div className="sprint-actions"><button className="meets-button" disabled={busy} onClick={() => void mutate(() => markNotification(item.id, !item.readAt))}>{item.readAt ? "Mark unread" : "Mark read"}</button><button className="meets-button" disabled={busy} onClick={() => void remove(item)}>Delete</button></div>}
      </li>)}</ul>
      {!compact && inbox && inbox.totalPages > 1 && <div className="sprint-actions"><button className="meets-button" disabled={!page} onClick={() => { setPage(p => p - 1); setLoading(true); }}>Previous</button><span>Page {page + 1} of {inbox.totalPages}</span><button className="meets-button" disabled={page + 1 >= inbox.totalPages} onClick={() => { setPage(p => p + 1); setLoading(true); }}>Next</button></div>}
    </>}
    {undo && <div className="notification-undo" role="status">Notification deleted. <button className="meets-button" disabled={busy} onClick={() => void mutate(async () => { await restoreNotification(undo.id); setUndo(null); })}>Undo</button></div>}
  </section>;
}
