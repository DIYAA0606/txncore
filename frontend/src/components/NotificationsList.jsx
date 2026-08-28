import React from "react";
import { api } from "../api/client";
import { Bell, Check, CheckCheck, Clock, AlertCircle } from "lucide-react";

export default function NotificationsList({ notifications = [], onUpdate, loading }) {
  const handleMarkAsRead = async (id) => {
    try {
      await api.markNotificationRead(id, true);
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error("Failed to mark notification as read", err);
    }
  };

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ background: "var(--primary-light)", color: "var(--primary)", padding: "0.5rem", borderRadius: "8px" }}>
            <Bell size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: "1.15rem", fontWeight: 700 }}>Activity Notifications</h3>
            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              Real-time transfer notifications & ledger events
            </p>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        {notifications.length === 0 ? (
          <div style={{ textAlign: "center", padding: "2rem", color: "var(--text-muted)" }}>
            {loading ? "Loading notifications..." : "No notifications yet."}
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              style={{
                padding: "1rem",
                borderRadius: "8px",
                border: "1px solid",
                borderColor: n.read ? "var(--border)" : "#bfdbfe",
                background: n.read ? "#ffffff" : "#f0f7ff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                transition: "all 0.15s ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem" }}>
                <div
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    background: n.read ? "#cbd5e1" : "var(--primary)",
                    marginTop: "6px",
                    flexShrink: 0,
                  }}
                />
                <div>
                  <div style={{ fontWeight: n.read ? 500 : 700, fontSize: "0.9rem", color: "var(--text-main)" }}>
                    {n.message}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "0.35rem", marginTop: "0.25rem" }}>
                    <Clock size={12} />
                    <span>{new Date(n.created_at).toLocaleString()}</span>
                  </div>
                </div>
              </div>

              <div>
                {!n.read ? (
                  <button
                    onClick={() => handleMarkAsRead(n.id)}
                    className="btn btn-secondary"
                    style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem" }}
                    title="Mark as read"
                  >
                    <Check size={14} />
                    <span>Mark Read</span>
                  </button>
                ) : (
                  <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                    <CheckCheck size={14} style={{ color: "var(--success)" }} />
                    <span>Read</span>
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
