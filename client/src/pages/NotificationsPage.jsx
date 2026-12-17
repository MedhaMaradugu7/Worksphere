import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { notificationsApi, notificationQueryKeys } from "../features/notifications/api/notificationsApi";
import { useAuth } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";

export default function NotificationsPage() {
  const { activeOrganization } = useAuth();
  const orgId = activeOrganization?._id;
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const params = { page, limit: 20, ...(unreadOnly ? { unread: "true" } : {}) };

  const query = useQuery({
    queryKey: notificationQueryKeys.list(orgId, params),
    queryFn: () => notificationsApi.list(params),
    enabled: Boolean(orgId),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["notifications", orgId] });

  const markOne = useMutation({
    mutationFn: (id) => notificationsApi.markRead(id),
    onSuccess: invalidate,
  });

  const markAll = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: invalidate,
  });

  const items = query.data?.data ?? [];
  const unreadCount = query.data?.unreadCount ?? 0;
  const pagination = query.data?.pagination ?? { page: 1, pages: 1, total: 0 };

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <h1>Notifications</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Organization-scoped alerts for assignments, comments, deadlines, and leave decisions.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`ws-btn ${!unreadOnly ? "ws-btn-navy" : ""}`}
            onClick={() => { setUnreadOnly(false); setPage(1); }}
          >
            All
          </button>
          <button
            type="button"
            className={`ws-btn ${unreadOnly ? "ws-btn-navy" : ""}`}
            onClick={() => { setUnreadOnly(true); setPage(1); }}
          >
            Unread ({unreadCount})
          </button>
          <button
            type="button"
            className="ws-btn ws-btn-primary"
            disabled={unreadCount === 0 || markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            {markAll.isPending ? "Marking…" : "Mark all as read"}
          </button>
        </div>
      </div>

      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.error ? (
        <ErrorState message={query.error.message} onRetry={query.refetch} />
      ) : items.length === 0 ? (
        <EmptyState
          title={unreadOnly ? "No unread notifications" : "No notifications yet"}
          description="You are all caught up in this organization."
        />
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {items.map((n) => (
            <article
              key={n._id}
              className="ws-card"
              style={{
                padding: "14px 18px",
                borderLeft: n.readAt ? "4px solid transparent" : "4px solid var(--ws-teal)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <strong>{n.title}</strong>
                  {!n.readAt && <span className="ws-badge ws-badge-teal">Unread</span>}
                  <span className="ws-muted" style={{ fontSize: "0.78rem" }}>
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </div>
                <p style={{ margin: "0 0 6px", fontSize: "0.9rem" }}>{n.message}</p>
                {n.link && (
                  <Link to={n.link} style={{ fontSize: "0.84rem" }}>
                    Open related page →
                  </Link>
                )}
              </div>
              {!n.readAt && (
                <button
                  type="button"
                  className="ws-btn ws-btn-sm"
                  disabled={markOne.isPending}
                  onClick={() => markOne.mutate(n._id)}
                >
                  Mark read
                </button>
              )}
            </article>
          ))}

          {pagination.pages > 1 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
              <span className="ws-muted">Page {pagination.page} of {pagination.pages} ({pagination.total} total)</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="ws-btn ws-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <button type="button" className="ws-btn ws-btn-sm" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
