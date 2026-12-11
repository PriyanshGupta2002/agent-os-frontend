import type {
  Conversation,
  ConversationCreate,
  ConversationUpdate,
} from "../types/conversations.types";

const API_URL = "/api/conversations";
import type { MessageHistoryResponse } from "../types/conversations.types";
async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.detail || "Something went wrong");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

export function getConversations() {
  return request<Conversation[]>("");
}

export function createConversation(data: ConversationCreate) {
  return request<Conversation>("", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getConversation(conversationId: string) {
  return request<Conversation>(`/${conversationId}`);
}

export function updateConversation(
  conversationId: string,
  data: ConversationUpdate,
) {
  return request<Conversation>(`/${conversationId}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function deleteConversation(conversationId: string) {
  return request<void>(`/${conversationId}`, {
    method: "DELETE",
  });
}

export function getConversationMessages(conversationId: string) {
  return request<MessageHistoryResponse>(`/${conversationId}/messages`);
}
