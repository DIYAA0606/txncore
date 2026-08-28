import React, { useState } from "react";
import { api } from "../api/client";
import { Send, CheckCircle2, AlertTriangle, AlertCircle, ArrowRightLeft, DollarSign } from "lucide-react";
import { formatCurrency } from "./AccountCard";

export default function TransferForm({ accounts = [], onTransferSuccess }) {
  const [fromAccountId, setFromAccountId] = useState(accounts[0]?.id ? String(accounts[0].id) : "");
  const [toAccountInput, setToAccountInput] = useState("");
  const [amountDollars, setAmountDollars] = useState("");
  const [loading, setLoading] = useState(false);

  // States: null | { type: 'success' | 'insufficient_funds' | 'error', message: string, details?: any }
  const [transferStatus, setTransferStatus] = useState(null);

  // If accounts change, ensure default selection
  React.useEffect(() => {
    if (!fromAccountId && accounts.length > 0) {
      setFromAccountId(String(accounts[0].id));
    }
  }, [accounts, fromAccountId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTransferStatus(null);

    const parsedAmount = parseFloat(amountDollars);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setTransferStatus({
        type: "error",
        message: "Please enter a valid transfer amount greater than $0.00",
      });
      return;
    }

    const amountCents = Math.round(parsedAmount * 100);
    const trimmedToInput = toAccountInput.trim();

    if (!trimmedToInput) {
      setTransferStatus({
        type: "error",
        message: "Please enter a destination account number or account ID",
      });
      return;
    }

    setLoading(true);

    try {
      let resolvedToAccountId = null;

      // Check if input is a pure numeric ID or an Account Number hex string
      if (/^\d+$/.test(trimmedToInput)) {
        resolvedToAccountId = parseInt(trimmedToInput, 10);
      } else {
        // Look up by account number
        try {
          const lookupRes = await api.lookupAccountByNumber(trimmedToInput);
          if (lookupRes?.account?.id) {
            resolvedToAccountId = lookupRes.account.id;
          }
        } catch (lookupErr) {
          throw new Error(`Recipient account "${trimmedToInput}" not found`);
        }
      }

      if (!resolvedToAccountId) {
        throw new Error("Could not resolve recipient account");
      }

      if (Number(fromAccountId) === Number(resolvedToAccountId)) {
        throw new Error("Cannot transfer to the same account");
      }

      const response = await api.transfer({
        fromAccountId: Number(fromAccountId),
        toAccountId: resolvedToAccountId,
        amountCents,
        idempotencyKey: `client-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      });

      setTransferStatus({
        type: "success",
        message: `Successfully transferred ${formatCurrency(amountCents)}!`,
        details: {
          transactionId: response.transaction?.id,
          status: response.transaction?.status,
          riskScore: response.riskScore,
          deduplicated: response.deduplicated,
        },
      });

      // Clear input fields on success
      setAmountDollars("");
      setToAccountInput("");

      if (onTransferSuccess) {
        onTransferSuccess();
      }
    } catch (err) {
      if (err.status === 422 || err.message?.toLowerCase().includes("insufficient funds")) {
        setTransferStatus({
          type: "insufficient_funds",
          message: "Insufficient Funds: Your account does not have enough balance to complete this transfer.",
          details: err.data?.transaction,
        });
      } else {
        setTransferStatus({
          type: "error",
          message: err.message || "Transfer failed. Please check your details and try again.",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const selectedSourceAccount = accounts.find((a) => String(a.id) === String(fromAccountId));

  return (
    <div className="card" data-testid="transfer-form-container">
      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.5rem" }}>
        <div style={{ background: "var(--primary-light)", color: "var(--primary)", padding: "0.5rem", borderRadius: "8px" }}>
          <ArrowRightLeft size={20} />
        </div>
        <div>
          <h3 style={{ fontSize: "1.15rem", fontWeight: 700 }}>Transfer Funds</h3>
          <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
            Instant, atomic, multi-threaded transfer with concurrency protection
          </p>
        </div>
      </div>

      {/* Success State Indicator */}
      {transferStatus?.type === "success" && (
        <div className="alert alert-success" data-testid="transfer-success-alert">
          <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: "2px" }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>{transferStatus.message}</div>
            <div style={{ fontSize: "0.8rem", marginTop: "0.25rem", opacity: 0.9 }}>
              Transaction ID: #{transferStatus.details?.transactionId} • Status: {transferStatus.details?.status || "COMPLETED"}
              {transferStatus.details?.riskScore !== undefined && ` • Risk Score: ${transferStatus.details?.riskScore}/100`}
            </div>
          </div>
        </div>
      )}

      {/* Insufficient Funds State Indicator */}
      {transferStatus?.type === "insufficient_funds" && (
        <div className="alert alert-danger" data-testid="transfer-insufficient-funds-alert">
          <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: "2px" }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>Insufficient Funds</div>
            <div style={{ fontSize: "0.85rem", marginTop: "0.2rem" }}>
              {transferStatus.message}
            </div>
            {selectedSourceAccount && (
              <div style={{ fontSize: "0.8rem", marginTop: "0.4rem", color: "#7f1d1d" }}>
                Current balance: <strong>{formatCurrency(selectedSourceAccount.balance_cents)}</strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* General Error State Indicator */}
      {transferStatus?.type === "error" && (
        <div className="alert alert-danger" data-testid="transfer-error-alert">
          <AlertCircle size={20} style={{ flexShrink: 0, marginTop: "2px" }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>Transfer Error</div>
            <div style={{ fontSize: "0.85rem", marginTop: "0.2rem" }}>{transferStatus.message}</div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} data-testid="transfer-form">
        <div className="form-group">
          <label className="form-label" htmlFor="fromAccountId">
            From Account
          </label>
          <select
            id="fromAccountId"
            className="form-select"
            value={fromAccountId}
            onChange={(e) => setFromAccountId(e.target.value)}
            required
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                Account #{acc.id} ({acc.account_number}) — Balance: {formatCurrency(acc.balance_cents)}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="toAccountInput">
            To Account (Number or Account ID)
          </label>
          <input
            id="toAccountInput"
            type="text"
            className="form-input"
            placeholder="e.g. A1B2C3D4E5F6 or 2"
            value={toAccountInput}
            onChange={(e) => setToAccountInput(e.target.value)}
            required
          />
          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.25rem", display: "block" }}>
            Enter the 12-character account number or numeric account ID.
          </span>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="amountDollars">
            Amount ($ USD)
          </label>
          <div style={{ position: "relative" }}>
            <DollarSign
              size={18}
              style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
            />
            <input
              id="amountDollars"
              type="number"
              step="0.01"
              min="0.01"
              className="form-input"
              style={{ paddingLeft: "2.5rem" }}
              placeholder="0.00"
              value={amountDollars}
              onChange={(e) => setAmountDollars(e.target.value)}
              required
            />
          </div>
        </div>

        <button
          type="submit"
          className="btn btn-primary"
          style={{ width: "100%", padding: "0.75rem" }}
          disabled={loading || accounts.length === 0}
        >
          {loading ? "Authorizing & Transferring..." : "Execute Transfer"}
          {!loading && <Send size={16} />}
        </button>
      </form>
    </div>
  );
}
