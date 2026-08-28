const BASE_URL = "";

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const token = localStorage.getItem("txncore_token");
  const headers = {
    "Content-Type": "application/json",
    ...options.headers,
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const isJson = (response.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await response.json() : null;

  if (!response.ok) {
    const message = data?.error || data?.message || `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export const api = {
  // Auth
  login: (credentials) =>
    request("/auth/login", {
      method: "POST",
      body: JSON.stringify(credentials),
    }),

  register: (credentials) =>
    request("/auth/register", {
      method: "POST",
      body: JSON.stringify(credentials),
    }),

  // Accounts
  getMyAccounts: () => request("/accounts/me"),

  getAccount: (id) => request(`/accounts/${id}`),

  lookupAccountByNumber: (accountNumber) =>
    request(`/accounts/by-number/${encodeURIComponent(accountNumber)}`),

  // Transactions
  transfer: ({ fromAccountId, toAccountId, amountCents, idempotencyKey }) =>
    request("/transactions/transfer", {
      method: "POST",
      body: JSON.stringify({
        fromAccountId: Number(fromAccountId),
        toAccountId: Number(toAccountId),
        amountCents: Number(amountCents),
        idempotencyKey,
      }),
    }),

  getAccountTransactions: (accountId, page = 1, limit = 10) =>
    request(`/accounts/${accountId}/transactions?page=${page}&limit=${limit}`),

  getTransaction: (id) => request(`/transactions/${id}`),

  // Notifications
  getNotifications: () => request("/notifications"),

  markNotificationRead: (id, read = true) =>
    request(`/notifications/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ read }),
    }),
};
