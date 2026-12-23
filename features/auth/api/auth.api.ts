import { apiError } from "@/lib/api/errors";
import { clearAllPendingIdempotencyKeys } from "@/lib/api/idempotency";

export interface AuthUser {
  id: string;
  email: string;
  is_active: boolean;
  is_verified: boolean;
}

export interface LoginResponse {
  user: AuthUser;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

function isAuthUser(value: unknown): value is AuthUser {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "email" in value &&
    typeof value.email === "string" &&
    "is_active" in value &&
    typeof value.is_active === "boolean" &&
    "is_verified" in value &&
    typeof value.is_verified === "boolean"
  );
}

export async function getCurrentUser(): Promise<AuthUser> {
  const response = await fetch("/api/auth/me", {
    credentials: "include",
    cache: "no-store",
  });
  const result: unknown = await response.json();

  if (!response.ok) {
    const detail =
      typeof result === "object" &&
      result !== null &&
      "detail" in result &&
      typeof result.detail === "string"
        ? result.detail
        : "Could not load the signed-in user.";
    throw new Error(detail);
  }

  if (!isAuthUser(result)) {
    throw new Error("The authentication service returned an invalid user.");
  }

  return result;
}

export async function logoutUser(): Promise<void> {
  const response = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  });

  if (!response.ok) {
    const result: unknown = await response.json().catch(() => null);
    const detail =
      typeof result === "object" &&
      result !== null &&
      "detail" in result &&
      typeof result.detail === "string"
        ? result.detail
        : "Could not log out.";
    throw new Error(detail);
  }

  clearAllPendingIdempotencyKeys();
}

export async function loginUser(data: LoginRequest) {
  let response: Response;
  try {
    response = await fetch("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error(
      "Could not reach the authentication service. Please try again.",
    );
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw apiError(result, "Login failed", response.headers);
  }

  return result as LoginResponse;
}

export async function registerUser(data: RegisterRequest) {
  let response: Response;
  try {
    response = await fetch("/api/auth/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error(
      "Could not reach the authentication service. Please try again.",
    );
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw apiError(result, "Registration failed", response.headers);
  }

  return result as AuthUser;
}
