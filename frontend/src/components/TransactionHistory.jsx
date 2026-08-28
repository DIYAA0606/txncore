import React, { useState, useEffect } from "react";
import { api } from "../api/client";
import { History, ChevronLeft, ChevronRight, ArrowDownLeft, ArrowUpRight, AlertCircle, RefreshCw } from "lucide-react";
import { formatCurrency } from "./AccountCard";

export default function TransactionHistory({ accountId, refreshTrigger }) {
  const [transactions, setTransactions] = useState([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchTransactions = async () => {
    if (!accountId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAccountTransactions(accountId, page, limit);
      setTransactions(data.transactions || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err.message || "Failed to load transaction history");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [accountId]);

  useEffect(() => {
    fetchTransactions();
  }, [accountId, page, limit, refreshTrigger]);

  const totalPages = Math.max(Math.ceil(total / limit), 1);

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ background: "var(--primary-light)", color: "var(--primary)", padding: "0.5rem", borderRadius: "8px" }}>
            <History size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: "1.15rem", fontWeight: 700 }}>Transaction History</h3>
            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              Paginated ledger for Account #{accountId}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <label style={{ fontSize: "0.8rem", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
            Show
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="form-select"
              style={{ width: "auto", padding: "0.25rem 0.5rem", fontSize: "0.8rem" }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
            </select>
          </label>

          <button
            onClick={fetchTransactions}
            className="btn btn-secondary"
            style={{ padding: "0.35rem 0.6rem" }}
            title="Reload Transactions"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Type</th>
              <th>Txn ID</th>
              <th>From / To</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "2.5rem", color: "var(--text-muted)" }}>
                  {loading ? "Loading transactions..." : "No transactions recorded for this account yet."}
                </td>
              </tr>
            ) : (
              transactions.map((txn) => {
                const isDebit = Number(txn.from_account_id) === Number(accountId);
                return (
                  <tr key={txn.id}>
                    <td>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          fontWeight: 600,
                          fontSize: "0.8rem",
                          color: isDebit ? "var(--danger)" : "var(--success)",
                        }}
                      >
                        {isDebit ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
                        {isDebit ? "Sent" : "Received"}
                      </span>
                    </td>
                    <td style={{ fontFamily: "monospace", fontSize: "0.8rem" }}>#{txn.id}</td>
                    <td style={{ fontSize: "0.85rem" }}>
                      {isDebit ? (
                        <span>
                          To Account <strong>#{txn.to_account_id}</strong>
                        </span>
                      ) : (
                        <span>
                          From Account <strong>#{txn.from_account_id}</strong>
                        </span>
                      )}
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      <span style={{ color: isDebit ? "var(--danger)" : "var(--success)" }}>
                        {isDebit ? "-" : "+"}
                        {formatCurrency(txn.amount_cents)}
                      </span>
                    </td>
                    <td>
                      {txn.status === "COMPLETED" && <span className="badge badge-success">Completed</span>}
                      {txn.status === "FAILED" && (
                        <span className="badge badge-danger" title={txn.failure_reason || "Failed"}>
                          Failed
                        </span>
                      )}
                      {txn.status === "PENDING" && <span className="badge badge-warning">Pending</span>}
                    </td>
                    <td style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                      {new Date(txn.created_at).toLocaleString()}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: "1.25rem",
          paddingTop: "0.75rem",
          borderTop: "1px solid var(--border)",
          fontSize: "0.85rem",
        }}
      >
        <span style={{ color: "var(--text-muted)" }}>
          Showing <strong>{transactions.length > 0 ? (page - 1) * limit + 1 : 0}</strong> -{" "}
          <strong>{Math.min(page * limit, total)}</strong> of <strong>{total}</strong> transactions
        </span>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <button
            onClick={() => setPage((p) => Math.max(p - 1, 1))}
            disabled={page <= 1 || loading}
            className="btn btn-secondary"
            style={{ padding: "0.35rem 0.75rem" }}
          >
            <ChevronLeft size={16} />
            <span>Prev</span>
          </button>

          <span style={{ fontWeight: 600, padding: "0 0.5rem" }}>
            Page {page} of {totalPages}
          </span>

          <button
            onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
            disabled={page >= totalPages || loading}
            className="btn btn-secondary"
            style={{ padding: "0.35rem 0.75rem" }}
          >
            <span>Next</span>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
