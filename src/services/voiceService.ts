import { auth } from '../lib/firebase';
import type { Category, FinancialAccount } from '../types/finance';
import type {
  ParsedVoiceTransaction,
  ParseVoiceRequest,
  ParseVoiceResponse,
} from '../types/voice';
import { apiUrl } from '../utils/apiBase';
import { extractApiResponseMessage } from '../utils/apiResponse';
import { getTodayDateKey } from '../utils/format';

const VOICE_PARSE_TIMEOUT_MS = 35_000;

export async function parseTransactionVoice(params: {
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  usdToCopRate: number;
  accounts: FinancialAccount[];
  categories: Category[];
}): Promise<ParsedVoiceTransaction> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
  }

  const idToken = await currentUser.getIdToken();

  const payload: ParseVoiceRequest = {
    transcript: params.transcript?.trim() || undefined,
    audioBase64: params.audioBase64 || undefined,
    audioMimeType: params.audioMimeType || undefined,
    todayDate: getTodayDateKey(),
    usdToCopRate: params.usdToCopRate,
    accounts: params.accounts.slice(0, 40).map((acc) => ({
      id: acc.id,
      name: acc.name,
      institution: acc.institution,
      kind: acc.kind,
      currency: acc.currency,
    })),
    categories: params.categories.slice(0, 50).map((cat) => ({
      id: cat.id,
      name: cat.name,
      type: cat.type,
    })),
  };

  const controller = new AbortController();
  const timer = window.setTimeout(
    () => controller.abort(),
    VOICE_PARSE_TIMEOUT_MS,
  );

  let res: Response;
  try {
    res = await fetch(apiUrl('/api/transactions/parse-voice'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'La interpretación tardó demasiado. Intenta con una frase más corta.',
      );
    }
    throw new Error(
      'No pudimos conectar con el servidor para interpretar tu voz. Revisa tu conexión.',
    );
  } finally {
    window.clearTimeout(timer);
  }

  const body = (await res.json().catch(() => ({}))) as Partial<ParseVoiceResponse> & {
    error?: unknown;
  };

  if (!res.ok || !body.parsed) {
    const fallback =
      res.status === 413
        ? 'El audio es demasiado largo. Intenta dictar en menos de 15 segundos.'
        : 'No pudimos interpretar tu dictado. Intenta nuevamente diciendo monto, concepto y cuenta.';
    throw new Error(extractApiResponseMessage(body, res.status, fallback));
  }

  return body.parsed;
}
