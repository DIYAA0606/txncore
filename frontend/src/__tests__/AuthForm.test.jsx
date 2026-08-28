import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AuthForm from "../components/AuthForm";
import { AuthProvider } from "../context/AuthContext";
import { api, ApiError } from "../api/client";

vi.mock("../api/client", () => ({
  api: {
    login: vi.fn(),
    register: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    constructor(message, status, data = null) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.data = data;
    }
  },
}));

describe("AuthForm Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders login form by default and handles invalid credentials error", async () => {
    const user = userEvent.setup();
    api.login.mockRejectedValueOnce(new ApiError("Invalid credentials", 401));

    render(
      <AuthProvider>
        <AuthForm />
      </AuthProvider>
    );

    expect(screen.getByText("Sign In to TxnCore")).toBeInTheDocument();
    const usernameInput = screen.getByLabelText(/Username/i);
    const passwordInput = screen.getByLabelText(/Password/i);
    const submitBtn = screen.getByRole("button", { name: /Sign In/i });

    await user.type(usernameInput, "wronguser");
    await user.type(passwordInput, "wrongpass");
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid credentials");
    });
  });

  it("switches to registration tab and enforces minimum password length", async () => {
    const user = userEvent.setup();

    render(
      <AuthProvider>
        <AuthForm />
      </AuthProvider>
    );

    const registerTab = screen.getByRole("button", { name: /^Register$/i });
    await user.click(registerTab);

    expect(screen.getByText("Create TxnCore Account")).toBeInTheDocument();

    const usernameInput = screen.getByLabelText(/Username/i);
    const passwordInput = screen.getByLabelText(/Password/i);
    const submitBtn = screen.getByRole("button", { name: /Create Account/i });

    await user.type(usernameInput, "newuser");
    await user.type(passwordInput, "short");
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Password must be at least 8 characters");
    });
    expect(api.register).not.toHaveBeenCalled();
  });
});
