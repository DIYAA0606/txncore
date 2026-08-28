import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TransferForm from "../components/TransferForm";
import { api, ApiError } from "../api/client";

// Mock the api module
vi.mock("../api/client", () => ({
  api: {
    lookupAccountByNumber: vi.fn(),
    transfer: vi.fn(),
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

describe("TransferForm Component", () => {
  const mockAccounts = [
    {
      id: 1,
      account_number: "ACCT11112222",
      balance_cents: 5000, // $50.00
      version: 0,
    },
    {
      id: 2,
      account_number: "ACCT33334444",
      balance_cents: 10000, // $100.00
      version: 0,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the transfer form with accounts populated in dropdown", () => {
    render(<TransferForm accounts={mockAccounts} onTransferSuccess={vi.fn()} />);

    expect(screen.getByText("Transfer Funds")).toBeInTheDocument();
    expect(screen.getByLabelText("From Account")).toBeInTheDocument();
    expect(screen.getByLabelText(/To Account/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Amount/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Execute Transfer/i })).toBeInTheDocument();
  });

  it("displays insufficient funds error clearly when transfer API returns 422", async () => {
    const user = userEvent.setup();
    const onTransferSuccess = vi.fn();

    // Mock transfer API throwing 422 Insufficient funds
    api.transfer.mockRejectedValueOnce(
      new ApiError("Insufficient funds", 422, {
        error: "Insufficient funds",
        transaction: { id: 99, status: "FAILED" },
      })
    );

    render(<TransferForm accounts={mockAccounts} onTransferSuccess={onTransferSuccess} />);

    // Fill in recipient account ID and amount ($75.00 > $50.00 balance)
    const toInput = screen.getByLabelText(/To Account/);
    const amountInput = screen.getByLabelText(/Amount/);
    const submitBtn = screen.getByRole("button", { name: /Execute Transfer/i });

    await user.type(toInput, "2");
    await user.type(amountInput, "75.00");
    await user.click(submitBtn);

    // Verify API called with cents
    await waitFor(() => {
      expect(api.transfer).toHaveBeenCalledWith(
        expect.objectContaining({
          fromAccountId: 1,
          toAccountId: 2,
          amountCents: 7500,
        })
      );
    });

    // Assert that the insufficient funds alert and error message are rendered
    await waitFor(() => {
      expect(screen.getByTestId("transfer-insufficient-funds-alert")).toBeInTheDocument();
      expect(screen.getByText(/Insufficient Funds: Your account does not have enough balance/i)).toBeInTheDocument();
    });

    expect(onTransferSuccess).not.toHaveBeenCalled();
  });

  it("displays success banner and clears form when transfer succeeds", async () => {
    const user = userEvent.setup();
    const onTransferSuccess = vi.fn();

    api.transfer.mockResolvedValueOnce({
      ok: true,
      transaction: { id: 101, status: "COMPLETED" },
      riskScore: 12,
    });

    render(<TransferForm accounts={mockAccounts} onTransferSuccess={onTransferSuccess} />);

    const toInput = screen.getByLabelText(/To Account/);
    const amountInput = screen.getByLabelText(/Amount/);
    const submitBtn = screen.getByRole("button", { name: /Execute Transfer/i });

    await user.type(toInput, "2");
    await user.type(amountInput, "25.00");
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByTestId("transfer-success-alert")).toBeInTheDocument();
      expect(screen.getByText(/Successfully transferred \$25\.00/i)).toBeInTheDocument();
    });

    expect(onTransferSuccess).toHaveBeenCalledTimes(1);
    expect(toInput.value).toBe("");
    expect(amountInput.value).toBe("");
  });

  it("resolves destination account by account number when hex number is provided", async () => {
    const user = userEvent.setup();
    api.lookupAccountByNumber.mockResolvedValueOnce({
      account: { id: 5, account_number: "RECP12345678" },
    });
    api.transfer.mockResolvedValueOnce({
      ok: true,
      transaction: { id: 102, status: "COMPLETED" },
      riskScore: 5,
    });

    render(<TransferForm accounts={mockAccounts} onTransferSuccess={vi.fn()} />);

    const toInput = screen.getByLabelText(/To Account/);
    const amountInput = screen.getByLabelText(/Amount/);
    const submitBtn = screen.getByRole("button", { name: /Execute Transfer/i });

    await user.type(toInput, "RECP12345678");
    await user.type(amountInput, "10.00");
    await user.click(submitBtn);

    await waitFor(() => {
      expect(api.lookupAccountByNumber).toHaveBeenCalledWith("RECP12345678");
      expect(api.transfer).toHaveBeenCalledWith(
        expect.objectContaining({
          fromAccountId: 1,
          toAccountId: 5,
          amountCents: 1000,
        })
      );
    });
  });
});
