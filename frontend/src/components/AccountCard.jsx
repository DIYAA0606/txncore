import React, { useState } from "react";
import { CreditCard, Copy, Check, TrendingUp } from "lucide-react";

export function formatCurrency(cents) {
  const dollars = (cents || 0) / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(dollars);
}

export default function AccountCard({ account, isSelected, onSelect }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(account.account_number);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      onClick={onSelect}
      className="card"
      style={{
        cursor: onSelect ? "pointer" : "default",
        borderColor: isSelected ? "var(--primary)" : "var(--border)",
        background: isSelected ? "linear-gradient(to bottom right, #ffffff, #f0f7ff)" : "#ffffff",
        borderWidth: isSelected ? "2px" : "1px",
        transition: "all 0.2s ease",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <div
            style={{
              background: isSelected ? "var(--primary)" : "#f1f5f9",
              color: isSelected ? "#ffffff" : "var(--text-muted)",
              padding: "0.5rem",
              borderRadius: "8px",
            }}
          >
            <CreditCard size={20} />
          </div>
          <div>
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
              Checking Account #{account.id}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <span style={{ fontFamily: "monospace", fontWeight: 600, fontSize: "0.95rem" }}>
                {account.account_number}
              </span>
              <button
                onClick={handleCopy}
                style={{ background: "none", border: "none", color: "var(--text-muted)", padding: "2px" }}
                title="Copy Account Number"
              >
                {copied ? <Check size={14} style={{ color: "var(--success)" }} /> : <Copy size={14} />}
              </button>
            </div>
          </div>
        </div>

        <span className="badge badge-success">Active</span>
      </div>

      <div style={{ marginTop: "1rem" }}>
        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.2rem" }}>Available Balance</div>
        <div style={{ fontSize: "1.85rem", fontWeight: 800, color: "var(--text-main)", letterSpacing: "-0.03em" }}>
          {formatCurrency(account.balance_cents)}
        </div>
      </div>

      <div
        style={{
          marginTop: "1rem",
          paddingTop: "0.75rem",
          borderTop: "1px solid var(--border)",
          display: "flex",
          justifyContent: "space-between",
          fontSize: "0.75rem",
          color: "var(--text-muted)",
        }}
      >
        <span>Optimistic Lock v{account.version || 0}</span>
        <span>{account.created_at ? new Date(account.created_at).toLocaleDateString() : "Just now"}</span>
      </div>
    </div>
  );
}
