export interface ProviderQuota {
  state?: 'ok' | 'rate_limited' | 'overloaded' | 'auth_error' | 'error';
  httpStatus?: number;
  lastModel?: string;
  updatedAt?: string;
  retryUntil?: string;
  remainingRequests?: string | null;
  limitRequests?: string | null;
  remainingTokens?: string | null;
  limitTokens?: string | null;
  resetRequests?: string | null;
  resetTokens?: string | null;
  openrouter?: {
    isFreeTier?: boolean;
    usageDaily?: number | null;
    usageMonthly?: number | null;
    limitRemaining?: number | null;
  };
  lastError?: {
    http_status: number | null;
    error_message: string | null;
    model: string;
    created_at: string;
  } | null;
}

export interface Provider {
  id: string;
  name: string;
  color: string;
  local: boolean;
  configured: boolean;
  defaultModels: string[];
  today?: { calls: number; errors: number; tokens: number };
  quota?: ProviderQuota;
}

export interface ModelList {
  provider: string;
  models: string[];
  source: 'live' | 'default';
  error: string | null;
}

export interface Conversation {
  id: string;
  title: string;
  provider: string | null;
  model: string | null;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

export interface Attachment {
  kind: 'image' | 'text';
  name: string;
  mime: string;
  size: number;
  dataUrl?: string;
  text?: string;
  pages?: number;
  truncated?: boolean;
}

export interface Message {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string | null;
  provider?: string | null;
  model?: string | null;
  attachments?: Attachment[];
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  latency_ms?: number | null;
  ttft_ms?: number | null;
  tokens_per_sec?: number | null;
  tokens_estimated?: number | null;
  status?: string | null;
  error?: string | null;
  streaming?: boolean;
}

export interface Agg {
  calls: number;
  success: number;
  errors: number;
  aborted: number;
  error_rate: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  avg_latency_ms: number | null;
  avg_ttft_ms: number | null;
  avg_tps: number | null;
}

export interface Stats {
  totals: Agg & { models_used: number; active_days: number; first_at: string | null; last_at: string | null };
  byProvider: (Agg & { provider: string; provider_name: string; color: string })[];
  byModel: (Agg & { provider: string; provider_name: string; model: string; color: string; last_at: string })[];
  daily: (Agg & { day: string })[];
  dailyByProvider: { day: string; provider: string; calls: number }[];
  hourly: { hour: number; calls: number }[];
  topErrors: { provider: string; model: string; error_message: string; count: number; last_at: string }[];
}

export interface LogRow {
  id: number;
  created_at: string;
  provider: string;
  model: string;
  status: string;
  http_status: number | null;
  error_message: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  tokens_estimated: number;
  latency_ms: number | null;
  ttft_ms: number | null;
  tokens_per_sec: number | null;
  prompt_preview: string | null;
}

export interface Filters {
  from?: string;
  to?: string;
  provider?: string;
  model?: string;
  status?: string;
  search?: string;
}
