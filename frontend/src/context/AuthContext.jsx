import React, { createContext, useContext, useState, useEffect } from "react";
import { api } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem("txncore_token") || null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const savedUser = localStorage.getItem("txncore_user");
    const savedToken = localStorage.getItem("txncore_token");
    if (savedUser && savedToken) {
      try {
        setUser(JSON.parse(savedUser));
        setToken(savedToken);
      } catch (err) {
        localStorage.removeItem("txncore_user");
        localStorage.removeItem("txncore_token");
      }
    }
    setLoading(false);
  }, []);

  const login = async (username, password) => {
    const data = await api.login({ username, password });
    setUser(data.user);
    setToken(data.token);
    localStorage.setItem("txncore_token", data.token);
    localStorage.setItem("txncore_user", JSON.stringify(data.user));
    return data;
  };

  const register = async (username, password) => {
    const data = await api.register({ username, password });
    setUser(data.user);
    setToken(data.token);
    localStorage.setItem("txncore_token", data.token);
    localStorage.setItem("txncore_user", JSON.stringify(data.user));
    return data;
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem("txncore_token");
    localStorage.removeItem("txncore_user");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token,
        loading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
