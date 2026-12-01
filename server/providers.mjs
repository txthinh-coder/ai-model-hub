// Cấu hình các nhà cung cấp AI. Tất cả đều dùng chuẩn OpenAI-compatible /chat/completions
import { readEnv } from './env.mjs';

const ollamaBase = (env) =>
  String(env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '').replace(/\/(v1|api)$/, '');

export const PROVIDERS = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    color: '#4285F4',
    keyVars: ['GEMINI_API_KEY'],
    baseUrl: () => 'https://generativelanguage.googleapis.com/v1beta/openai',
    apiKey: (env) => env.GEMINI_API_KEY,
    defaultModels: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemma-4-31b-it'],
    async listModels(env) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(env.GEMINI_API_KEY)}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      return (j.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .filter((id) => /gemini|gemma/.test(id) && !/embedding|image|tts|audio|live|robotics|computer-use|transcribe|banana|omni|customtools/.test(id));
    },
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    color: '#F55036',
    keyVars: ['GROQ_API_KEY'],
    baseUrl: () => 'https://api.groq.com/openai/v1',
    apiKey: (env) => env.GROQ_API_KEY,
    defaultModels: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'],
    async listModels(env) {
      const j = await getJson('https://api.groq.com/openai/v1/models', env.GROQ_API_KEY);
      return (j.data || [])
        .filter((m) => m.active !== false)
        .map((m) => m.id)
        .filter((id) => !/whisper|tts|playai|guard|distil|orpheus/.test(id));
    },
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter (free)',
    color: '#8B5CF6',
    keyVars: ['OPENROUTER_API_KEY'],
    baseUrl: () => 'https://openrouter.ai/api/v1',
    apiKey: (env) => env.OPENROUTER_API_KEY,
    extraHeaders: { 'HTTP-Referer': 'http://localhost:5174', 'X-Title': 'AI Model Hub' },
    defaultModels: ['openrouter/free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-lightning:free'],
    async listModels() {
      const j = await getJson('https://openrouter.ai/api/v1/models');
      return (j.data || [])
        .filter((m) => m.id.endsWith(':free') || (m.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0))
        .map((m) => m.id)
        .filter((id) => !/lyria|image|audio|tts/.test(id));
    },
  },
  nvidia: {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    color: '#76B900',
    keyVars: ['NVIDIA_API_KEY'],
    baseUrl: () => 'https://integrate.api.nvidia.com/v1',
    apiKey: (env) => env.NVIDIA_API_KEY,
    defaultModels: ['z-ai/glm-5.3-flash', 'moonshotai/kimi-k3.1-pro', 'mistralai/mistral-large-4-1t-a52b'],
    async listModels(env) {
      const j = await getJson('https://integrate.api.nvidia.com/v1/models', env.NVIDIA_API_KEY);
      return (j.data || [])
        .map((m) => m.id)
        .filter((id) => !/embed|rerank|reward|guard|clip|parse|safety|vila|neva|kosmos|deplot|paligemma|fuyu|retriever|nemoretriever|detector|pii|riva|starcoder|cosmos|calibration/.test(id));
    },
  },
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    color: '#F38020',
    keyVars: ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'],
    baseUrl: (env) => `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`,
    apiKey: (env) => env.CLOUDFLARE_API_TOKEN,
    defaultModels: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/openai/gpt-oss-120b', '@cf/zai-org/glm-4.7-flash'],
    async listModels(env) {
      const j = await getJson(
        `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/models/search?task=Text%20Generation&per_page=200`,
        env.CLOUDFLARE_API_TOKEN,
      );
      return (j.result || []).map((m) => m.name).filter((id) => !/guard|lora|phonellm/.test(id));
    },
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (local)',
    color: '#94A3B8',
    keyVars: [],
    local: true,
    baseUrl: (env) => `${ollamaBase(env)}/v1`,
    apiKey: () => 'ollama',
    defaultModels: [],
    async listModels(env) {
      const r = await fetch(`${ollamaBase(env)}/api/tags`, { signal: AbortSignal.timeout(3000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      return (j.models || []).map((m) => m.name);
    },
  },
};

async function getJson(url, key) {
  const r = await fetch(url, {
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

export function isConfigured(p, env = readEnv()) {
  if (p.local) return true;
  return p.keyVars.every((k) => String(env[k] || '').trim().length > 0);
}

export function defaultModelsFor(p, env = readEnv()) {
  if (p.id === 'ollama') return env.OLLAMA_MODEL ? [env.OLLAMA_MODEL] : [];
  return p.defaultModels;
}

// Cache danh sách model 10 phút
const modelCache = new Map();
// Trạng thái hạn mức / lỗi gần nhất theo từng provider (từ response headers)
const quotaState = new Map();

function updateQuotaFromResponse(providerId, model, res) {
  const h = res.headers;
  const retryAfterSec = Number(h.get('retry-after')) || null;
  let state = 'ok';
  if (res.status === 429) state = 'rate_limited';
  else if (res.status === 503 || res.status === 529) state = 'overloaded';
  else if (res.status === 401 || res.status === 402 || res.status === 403) state = 'auth_error';
  else if (!res.ok) state = 'error';

  const prev = quotaState.get(providerId) || {};
  quotaState.set(providerId, {
    ...prev,
    state,
    httpStatus: res.status,
    lastModel: model,
    updatedAt: new Date().toISOString(),
    retryUntil: res.status === 429 ? new Date(Date.now() + (retryAfterSec || 60) * 1000).toISOString() : undefined,
    remainingRequests: h.get('x-ratelimit-remaining-requests') ?? prev.remainingRequests ?? null,
    limitRequests: h.get('x-ratelimit-limit-requests') ?? prev.limitRequests ?? null,
    remainingTokens: h.get('x-ratelimit-remaining-tokens') ?? prev.remainingTokens ?? null,
    limitTokens: h.get('x-ratelimit-limit-tokens') ?? prev.limitTokens ?? null,
    resetRequests: h.get('x-ratelimit-reset-requests') ?? prev.resetRequests ?? null,
    resetTokens: h.get('x-ratelimit-reset-tokens') ?? prev.resetTokens ?? null,
  });
}

let orKeyCache = { at: 0, data: null };
export async function getOpenRouterKeyInfo(env = readEnv()) {
  const key = String(env.OPENROUTER_API_KEY || '').trim();
  if (!key) return null;
  if (Date.now() - orKeyCache.at < 60_000 && orKeyCache.data) return orKeyCache.data;
  try {
    const r = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const d = j.data || j;
    orKeyCache = {
      at: Date.now(),
      data: {
        isFreeTier: d.is_free_tier ?? true,
        usageDaily: d.usage_daily ?? null,
        usageMonthly: d.usage_monthly ?? null,
        limitRemaining: d.limit_remaining ?? null,
      },
    };
    return orKeyCache.data;
  } catch {
    return null;
  }
}

export function getQuotaSnapshot(providerId) {
  const q = quotaState.get(providerId);
  if (!q) return null;
  if (q.state === 'rate_limited' && q.retryUntil && Date.now() > Date.parse(q.retryUntil)) {
    return { ...q, state: 'ok', retryUntil: undefined };
  }
  return q;
}

export async function getModels(providerId, refresh = false) {
  const p = PROVIDERS[providerId];
  if (!p) throw new Error('Provider không tồn tại');
  const env = readEnv();
  const cached = modelCache.get(providerId);
  if (!refresh && cached && Date.now() - cached.at < 10 * 60 * 1000) return cached;
  let models = [];
  let source = 'live';
  let error = null;
  try {
    models = await p.listModels(env);
  } catch (e) {
    error = String(e.message || e);
  }
  if (!models.length) {
    models = defaultModelsFor(p, env);
    source = 'default';
  }
  models = [...new Set(models)].sort((a, b) => a.localeCompare(b));
  const result = { provider: providerId, models, source, error, at: Date.now() };
  if (!error) modelCache.set(providerId, result);
  return result;
}

/** Model mặc định: ưu tiên model gợi ý còn tồn tại trong danh sách live */
export async function preferredModel(providerId) {
  const p = PROVIDERS[providerId];
  const { models } = await getModels(providerId);
  return defaultModelsFor(p).find((m) => models.includes(m)) || models[0] || null;
}

export function extractError(text, status) {
  try {
    let j = JSON.parse(text);
    if (Array.isArray(j)) j = j[0];
    const msg = j?.error?.message || j?.errors?.[0]?.message || j?.message || j?.detail || j?.error;
    if (msg) return `HTTP ${status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`.slice(0, 500);
  } catch {
    /* không phải JSON */
  }
  return `HTTP ${status}: ${String(text || '').slice(0, 300) || 'Lỗi không xác định'}`;
}

/** Mở stream chat; tự thử lại không kèm stream_options nếu provider không hỗ trợ */
export async function openChatStream(providerId, payload, signal) {
  const p = PROVIDERS[providerId];
  const env = readEnv();
  const url = `${p.baseUrl(env)}/chat/completions`;
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${p.apiKey(env)}`,
    ...(p.extraHeaders || {}),
  };
  const send = (body) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });

  let res = await send({ ...payload, stream: true, stream_options: { include_usage: true } });
  if (res.status === 400 || res.status === 422) {
    const text = await res.text();
    if (/stream_options|include_usage|unrecognized|unknown|extra/i.test(text)) {
      res = await send({ ...payload, stream: true });
    } else {
      updateQuotaFromResponse(providerId, payload.model, res);
      return { ok: false, status: res.status, error: extractError(text, res.status) };
    }
  }
  updateQuotaFromResponse(providerId, payload.model, res);
  if (!res.ok) {
    return { ok: false, status: res.status, error: extractError(await res.text(), res.status) };
  }
  return { ok: true, status: res.status, res };
}
