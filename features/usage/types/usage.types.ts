export type PricingStatus = "priced" | "unpriced" | "partial";

export interface UsageSummaryEvent {
  total_estimated_usd: number | null;
  total_estimated_inr: number | null;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cached_input_tokens: number;
  total_reasoning_tokens: number;
  total_invocations: number;
  unpriced_invocations: number;
  missing_usage_invocations: number;
}

export interface PerResponseAverage {
  average_cost_usd: number | null;
  average_cost_inr: number | null;
  priced_responses: number;
  unpriced_responses: number;
}

export interface DailyTimelineItem {
  date: string;
  input_tokens: number;
  output_tokens: number;
  estimated_usd: number | null;
  estimated_inr: number | null;
  priced_invocations: number;
  unpriced_invocations: number;
}

export interface ModelBreakdownItem {
  provider: string;
  model: string;
  invocation_count: number;
  input_tokens: number;
  output_tokens: number;
  estimated_usd: number | null;
  estimated_inr: number | null;
  unpriced_invocations: number;
}

export interface UsageSummary {
  summary: UsageSummaryEvent;
  per_response_average: PerResponseAverage;
  daily_timeline: DailyTimelineItem[];
  model_breakdown: ModelBreakdownItem[];
  total_assistant_responses: number;
}

export interface InvocationDetail {
  invocation_id: string;
  provider: string;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cached_input_tokens: number | null;
  reasoning_tokens: number | null;
  estimated_usd: number | null;
  estimated_inr: number | null;
  pricing_status: "priced" | "unpriced";
  usage_available: boolean;
  recorded_at: string;
}

export interface MessageUsageResponse {
  message_id: string;
  conversation_id: string;
  run_id: string | null;
  aggregate_input_tokens: number;
  aggregate_output_tokens: number;
  aggregate_estimated_usd: number | null;
  aggregate_estimated_inr: number | null;
  pricing_status: PricingStatus;
  usage_available: boolean;
  invocations: InvocationDetail[];
  models: ModelBreakdownItem[];
}

export interface UsageHistoryItem {
  message_id: string | null;
  run_id: string | null;
  conversation_id: string;
  recorded_at: string;
  input_tokens: number;
  output_tokens: number;
  estimated_usd: number | null;
  estimated_inr: number | null;
  pricing_status: PricingStatus;
  models: string[];
}

export interface UsageHistoryResponse {
  items: UsageHistoryItem[];
  next_cursor: string | null;
}

export interface UsageHistoryParams {
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}
