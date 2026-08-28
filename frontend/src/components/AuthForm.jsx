import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { ShieldCheck, User, Lock, AlertCircle, ArrowRight, CheckCircle } from "lucide-react";

export default function AuthForm() {
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);

  const { login, register } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    // Client-side validation
    if (!username.trim()) {
      setError("Username is required");
      return;
    }
    if (isRegister) {
      if (username.length < 3 || username.length > 30) {
        setError("Username must be between 3 and 30 characters");
        return;
      }
      if (!/^[A-Za-z0-9_]+$/.test(username)) {
        setError("Username can only contain alphanumeric characters and underscores");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters");
        return;
      }
    }

    setLoading(true);
    try {
      if (isRegister) {
        await register(username, password);
        setSuccessMessage("Account created successfully! Welcome to TxnCore.");
      } else {
        await login(username, password);
      }
    } catch (err) {
      setError(err.message || "Authentication failed. Please check your credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "1.5rem" }}>
      <div className="card" style={{ width: "100%", maxWidth: "440px", padding: "2.25rem" }}>
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <div
            style={{
              display: "inline-flex",
              background: "var(--primary-light)",
              color: "var(--primary)",
              padding: "0.875rem",
              borderRadius: "16px",
              marginBottom: "1rem",
            }}
          >
            <ShieldCheck size={36} />
          </div>
          <h2 style={{ fontSize: "1.6rem", fontWeight: 700, color: "var(--text-main)", marginBottom: "0.25rem" }}>
            {isRegister ? "Create TxnCore Account" : "Sign In to TxnCore"}
          </h2>
          <p style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
            {isRegister
              ? "Register to get an instant digital account & transfer balance"
              : "Access your accounts, transfers, and transaction logs"}
          </p>
        </div>

        {/* Tab Switch */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            background: "#f1f5f9",
            borderRadius: "8px",
            padding: "0.25rem",
            marginBottom: "1.5rem",
          }}
        >
          <button
            type="button"
            onClick={() => {
              setIsRegister(false);
              setError(null);
            }}
            style={{
              padding: "0.5rem",
              borderRadius: "6px",
              border: "none",
              background: !isRegister ? "#ffffff" : "transparent",
              fontWeight: 600,
              fontSize: "0.875rem",
              color: !isRegister ? "var(--primary)" : "var(--text-muted)",
              boxShadow: !isRegister ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setIsRegister(true);
              setError(null);
            }}
            style={{
              padding: "0.5rem",
              borderRadius: "6px",
              border: "none",
              background: isRegister ? "#ffffff" : "transparent",
              fontWeight: 600,
              fontSize: "0.875rem",
              color: isRegister ? "var(--primary)" : "var(--text-muted)",
              boxShadow: isRegister ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="alert alert-danger" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
            <div>{error}</div>
          </div>
        )}

        {successMessage && (
          <div className="alert alert-success" role="alert">
            <CheckCircle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
            <div>{successMessage}</div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="username">
              Username
            </label>
            <div style={{ position: "relative" }}>
              <User
                size={18}
                style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
              />
              <input
                id="username"
                type="text"
                className="form-input"
                style={{ paddingLeft: "2.5rem" }}
                placeholder="e.g. alice_smith"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>
            {isRegister && (
              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.25rem", display: "block" }}>
                3-30 characters, alphanumeric and underscores only.
              </span>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="password">
              Password
            </label>
            <div style={{ position: "relative" }}>
              <Lock
                size={18}
                style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
              />
              <input
                id="password"
                type="password"
                className="form-input"
                style={{ paddingLeft: "2.5rem" }}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isRegister ? "new-password" : "current-password"}
                required
              />
            </div>
            {isRegister && (
              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.25rem", display: "block" }}>
                Minimum 8 characters.
              </span>
            )}
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", padding: "0.75rem", marginTop: "0.5rem" }}
            disabled={loading}
          >
            {loading ? "Processing..." : isRegister ? "Create Account" : "Sign In"}
            {!loading && <ArrowRight size={16} />}
          </button>
        </form>
      </div>
    </div>
  );
}
