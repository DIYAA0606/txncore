import React from "react";
import { useAuth } from "../context/AuthContext";
import { LogOut, Bell, ShieldCheck, RefreshCw } from "lucide-react";

export default function Navbar({ onRefresh, unreadCount = 0, onOpenNotifications }) {
  const { user, logout } = useAuth();

  return (
    <header style={{ background: "#ffffff", borderBottom: "1px solid var(--border)", position: "sticky", top: 0, zIndex: 40 }}>
      <div className="container" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "1rem 1.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ background: "var(--primary)", color: "#fff", padding: "0.5rem", borderRadius: "8px", display: "flex" }}>
            <ShieldCheck size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--text-main)", letterSpacing: "-0.025em" }}>TxnCore</h1>
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "block" }}>Enterprise Transaction Engine</span>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <button
            onClick={onRefresh}
            title="Refresh Account Data"
            className="btn btn-secondary"
            style={{ padding: "0.5rem 0.75rem" }}
          >
            <RefreshCw size={16} />
            <span style={{ display: "none", md: "inline" }}>Refresh</span>
          </button>

          <button
            onClick={onOpenNotifications}
            className="btn btn-secondary"
            style={{ position: "relative", padding: "0.5rem 0.75rem" }}
            title="Notifications"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: "-4px",
                  right: "-4px",
                  background: "var(--danger)",
                  color: "#fff",
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  width: "18px",
                  height: "18px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {unreadCount}
              </span>
            )}
          </button>

          <div style={{ borderLeft: "1px solid var(--border)", height: "24px", margin: "0 0.25rem" }} />

          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "0.875rem", fontWeight: 600 }}>{user?.username}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>User ID: #{user?.id}</div>
          </div>

          <button onClick={logout} className="btn btn-secondary" style={{ color: "var(--danger)" }}>
            <LogOut size={16} />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}
