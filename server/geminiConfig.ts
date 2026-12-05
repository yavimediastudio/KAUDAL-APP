import { GoogleGenAI } from '@google/genai';

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/^["']+|["']+$/g, '').trim();
  if (!trimmed || trimmed === 'MY_GEMINI_API_KEY') return '';
  return trimmed;
}

export function resolveGeminiApiKey(): string {
  return (
    cleanEnvValue(process.env.GEMINI_API_KEY) ||
    cleanEnvValue(process.env.GOOGLE_API_KEY) ||
    cleanEnvValue(process.env.GOOGLE_GENERATIVE_AI_API_KEY)
  );
}

export function createServerGeminiClient(timeoutMs?: number): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      ...(timeoutMs ? { timeout: timeoutMs } : {}),
    },
  });
}
