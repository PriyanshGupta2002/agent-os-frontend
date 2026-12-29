export type FeedbackAction = "like" | "dislike";

export interface FeedbackCreate {
  action: FeedbackAction;
  comment?: string | null;
}

export interface FeedbackResponse {
  id: string;
  user_id: string;
  conversation_id: string;
  message_id: string;
  action: FeedbackAction;
  comment: string | null;
  created_at: string;
  updated_at: string;
}
