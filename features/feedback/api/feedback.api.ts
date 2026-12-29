import type { FeedbackCreate, FeedbackResponse } from "../types/feedback.types";

const API_BASE = "/api";

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    credentials: "include",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(
      (error && error.detail) || `Request failed with status ${response.status}`,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function getFeedback(messageId: string): Promise<FeedbackResponse | null> {
  return request<FeedbackResponse | null>(`/messages/${messageId}/feedback`);
}

export async function submitFeedback(
  messageId: string,
  data: FeedbackCreate,
): Promise<FeedbackResponse> {
  return request<FeedbackResponse>(`/messages/${messageId}/feedback`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}
