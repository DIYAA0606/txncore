import React, { useState, useEffect, useCallback } from "react";
import { api } from "../api/client";
import Navbar from "./Navbar";
import AccountCard from "./AccountCard";
import TransferForm from "./TransferForm";
import TransactionHistory from "./TransactionHistory";
import NotificationsList from "./NotificationsList";
import { AlertCircle, RefreshCw } from "lucide-react";

export default function Dashboard() {
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [activeTab, setActiveTab] = useState("all"); // "all" | "transfers" | "history" | "notifications"

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accRes, notifRes] = await Promise.all([
        api.getMyAccounts(),
        api.getNotifications(),
      ]);

      const accList = accRes.accounts || [];
      setAccounts(accList);
      if (accList.length > 0 && !selectedAccountId) {
        setSelectedAccountId(accList[0].id);
      } else if (accList.length > 0 && !accList.some((a) => a.id === selectedAccountId)) {
        setSelectedAccountId(accList[0].id);
      }

      setNotifications(notifRes.notifications || []);
    } catch (err) {
      setError(err.message || "Failed to load account data");
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const handleRefresh = () => {
    setRefreshTrigger((prev) => prev + 1);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Navbar
        onRefresh={handleRefresh}
        unreadCount={unreadCount}
        onOpenNotifications={() => setActiveTab("notifications")}
      />

      <main className="container" style={{ flex: 1, paddingBottom: "3rem" }}>
        {error && (
          <div className="alert alert-danger" style={{ marginTop: "1rem" }}>
            <AlertCircle size={20} />
            <span>{error}</span>
          </div>
        )}

        {/* Account Cards Row */}
        <section style={{ marginTop: "1.5rem", marginBottom: "2rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <div>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 700 }}>Your Accounts</h2>
              <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Select an account to view dedicated transaction logs
              </p>
            </div>
            {loading && (
              <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <RefreshCw size={14} className="animate-spin" />
                Syncing balances...
              </span>
            )}
          </div>

          {accounts.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "2rem" }}>
              <p style={{ color: "var(--text-muted)" }}>No accounts found.</p>
            </div>
          ) : (
            <div className="grid-3">
              {accounts.map((acc) => (
                <AccountCard
                  key={acc.id}
                  account={acc}
                  isSelected={acc.id === selectedAccountId}
                  onSelect={() => setSelectedAccountId(acc.id)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Navigation Tabs for Mobile / Flexible View */}
        <div
          style={{
            display: "flex",
            gap: "0.5rem",
            marginBottom: "1.5rem",
            borderBottom: "1px solid var(--border)",
            paddingBottom: "0.5rem",
          }}
        >
          <button
            onClick={() => setActiveTab("all")}
            className="btn"
            style={{
              background: activeTab === "all" ? "var(--primary-light)" : "transparent",
              color: activeTab === "all" ? "var(--primary)" : "var(--text-muted)",
              fontWeight: 600,
              padding: "0.4rem 0.8rem",
            }}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab("transfers")}
            className="btn"
            style={{
              background: activeTab === "transfers" ? "var(--primary-light)" : "transparent",
              color: activeTab === "transfers" ? "var(--primary)" : "var(--text-muted)",
              fontWeight: 600,
              padding: "0.4rem 0.8rem",
            }}
          >
            Transfer Money
          </button>
          <button
            onClick={() => setActiveTab("history")}
            className="btn"
            style={{
              background: activeTab === "history" ? "var(--primary-light)" : "transparent",
              color: activeTab === "history" ? "var(--primary)" : "var(--text-muted)",
              fontWeight: 600,
              padding: "0.4rem 0.8rem",
            }}
          >
            Transactions Ledger
          </button>
          <button
            onClick={() => setActiveTab("notifications")}
            className="btn"
            style={{
              background: activeTab === "notifications" ? "var(--primary-light)" : "transparent",
              color: activeTab === "notifications" ? "var(--primary)" : "var(--text-muted)",
              fontWeight: 600,
              padding: "0.4rem 0.8rem",
            }}
          >
            Notifications {unreadCount > 0 && `(${unreadCount})`}
          </button>
        </div>

        {/* Main Content Layout */}
        {(activeTab === "all" || activeTab === "transfers") && (
          <div className="grid-2" style={{ marginBottom: "2rem" }}>
            <TransferForm
              accounts={accounts}
              onTransferSuccess={handleRefresh}
            />

            {(activeTab === "all" || activeTab === "notifications") && (
              <NotificationsList
                notifications={notifications}
                onUpdate={handleRefresh}
                loading={loading}
              />
            )}
          </div>
        )}

        {/* Transaction History Section */}
        {(activeTab === "all" || activeTab === "history") && (
          <section style={{ marginTop: "1rem" }}>
            <TransactionHistory
              accountId={selectedAccountId}
              refreshTrigger={refreshTrigger}
            />
          </section>
        )}

        {activeTab === "notifications" && activeTab !== "all" && (
          <section style={{ marginTop: "1rem" }}>
            <NotificationsList
              notifications={notifications}
              onUpdate={handleRefresh}
              loading={loading}
            />
          </section>
        )}
      </main>
    </div>
  );
}
