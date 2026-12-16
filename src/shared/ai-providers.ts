// The AI chat providers the Owner can choose in the dashboard. Both speak the
// OpenAI Chat Completions API, so one client serves both.

export const AI_PROVIDERS = {
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.1-8b-instant",
    keysUrl: "https://console.groq.com/keys",
  },
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
    keysUrl: "https://platform.openai.com/api-keys",
  },
} as const;

export type AiProvider = keyof typeof AI_PROVIDERS;
export const AI_PROVIDER_IDS = Object.keys(AI_PROVIDERS) as AiProvider[];

/** What the dashboard shows about a saved key. The key itself never leaves the Worker. */
export interface AiKeyInfo {
  provider: AiProvider;
  model: string;
  last4: string;
  updated_at: number;
  updated_by: string | null;
}
