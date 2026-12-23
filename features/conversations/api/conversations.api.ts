import { apiError } from "@/lib/api/errors";
import {
  clearPendingIdempotencyKey,
  idempotencyKeyFor,
} from "@/lib/api/idempotency";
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
    throw apiError(error, "Something went wrong", response.headers);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

export function getConversations() {
  return request<Conversation[]>("");
}

export async function createConversation(
  data: ConversationCreate,
  idempotencyKey?: string,
): Promise<Conversation> {
  const slot = "conversations.create";
  const conversation = await request<Conversation>("", {
    method: "POST",
    headers: {
      "Idempotency-Key": idempotencyKeyFor(
        slot,
        JSON.stringify(data),
        idempotencyKey,
      ),
    },
    body: JSON.stringify(data),
  });
  if (!idempotencyKey?.trim()) {
    clearPendingIdempotencyKey(slot);
  }
  return conversation;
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
