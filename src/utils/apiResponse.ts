/**
 * Safely extracts a human-readable message from an unsuccessful JSON API response.
 * Prevents `[object Object]` when upstream platforms (e.g. Vercel or proxies)
 * return structured objects like `{ error: { code: "404", message: "..." } }`.
 */
export function extractApiResponseMessage(
  body: unknown,
  status: number,
  fallback: string,
): string {
  if (body && typeof body === 'object') {
    const rawError = (body as { error?: unknown; message?: unknown }).error;
    if (typeof rawError === 'string' && rawError.trim().length > 0) {
      return rawError.trim();
    }
    if (rawError && typeof rawError === 'object') {
      const code = String(
        (rawError as { code?: unknown }).code ?? '',
      ).toUpperCase();
      const msg = (rawError as { message?: unknown }).message;
      if (status === 404 || code === '404' || code === 'NOT_FOUND') {
        return 'El servicio de análisis IA (/api) no está disponible en este servidor. Si desplegaste en Vercel, asegúrate de subir los cambios más recientes y configurar GEMINI_API_KEY.';
      }
      if (typeof msg === 'string' && msg.trim().length > 0) {
        return msg.trim();
      }
    }
    const topMsg = (body as { message?: unknown }).message;
    if (typeof topMsg === 'string' && topMsg.trim().length > 0) {
      return topMsg.trim();
    }
  }

  if (status === 404) {
    return 'El servicio de análisis IA (/api) no está disponible en este servidor. Si desplegaste en Vercel, asegúrate de subir los cambios más recientes y configurar GEMINI_API_KEY.';
  }

  return fallback;
}
