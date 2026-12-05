import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import type { Request, Response } from 'express';
import { verifyFirebaseRequestUser } from './analyst.ts';
import type {
  ScreenshotAccountContext,
  ScreenshotCategoryContext,
} from '../src/types/screenshot.ts';
import type {
  ParsedVoiceTransaction,
  ParseVoiceRequest,
} from '../src/types/voice.ts';

const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const PRIMARY_PARSE_MODEL = 'gemini-4-hydrogen';
const FALLBACK_PARSE_MODEL = 'gemini-3.1-flash-lite';

const MAX_AUDIO_BASE64_LENGTH = 5_500_000;
const MAX_TRANSCRIPT_LENGTH = 600;
const MAX_ACCOUNTS_CONTEXT = 40;
const MAX_CATEGORIES_CONTEXT = 50;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/aac',
  'audio/x-m4a',
]);

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

function isRetryableError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (typeof status === 'number') {
    return status === 429 || (status >= 500 && status <= 599);
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('timeout')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeAudioMimeType(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/wave' || base === 'audio/x-wav') return 'audio/wav';
  return ALLOWED_AUDIO_MIME_TYPES.has(base) ? base : null;
}

function sanitizeAccountsContext(raw: unknown): ScreenshotAccountContext[] {
  if (!Array.isArray(raw)) return [];
  const validKinds = new Set([
    'savings',
    'savings_box',
    'etf',
    'crypto',
    'credit_card',
    'loan',
    'cash',
  ]);
  const out: ScreenshotAccountContext[] = [];
  for (const item of raw.slice(0, MAX_ACCOUNTS_CONTEXT)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 128) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
    const institution =
      typeof obj.institution === 'string'
        ? obj.institution.trim().slice(0, 60)
        : '';
    const kind = typeof obj.kind === 'string' ? obj.kind : '';
    const currency = obj.currency === 'USD' ? 'USD' : 'COP';
    if (!id || !name || !validKinds.has(kind)) continue;
    out.push({
      id,
      name,
      institution,
      kind: kind as ScreenshotAccountContext['kind'],
      currency,
    });
  }
  return out;
}

function sanitizeCategoriesContext(raw: unknown): ScreenshotCategoryContext[] {
  if (!Array.isArray(raw)) return [];
  const out: ScreenshotCategoryContext[] = [];
  for (const item of raw.slice(0, MAX_CATEGORIES_CONTEXT)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 128) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 40) : '';
    const type =
      obj.type === 'income' || obj.type === 'expense' ? obj.type : null;
    if (!id || !name || !type) continue;
    out.push({ id, name, type });
  }
  return out;
}

function buildVoiceParseSchema(): Schema {
  return {
    type: Type.OBJECT,
    properties: {
      isFinancialMovement: {
        type: Type.BOOLEAN,
        description:
          'true si la frase dictada describe un gasto, ingreso o traslado financiero; false si no tiene relación con finanzas o no hay intención clara.',
      },
      type: {
        type: Type.STRING,
        enum: ['expense', 'income', 'transfer'],
        description:
          'expense para pagos/compras/gastos, income para cobros/salario/ingresos, transfer para traslados entre cuentas propias o pago de tarjeta propia.',
      },
      amountCOP: {
        type: Type.NUMBER,
        description:
          'Monto entero positivo en pesos colombianos (COP). Si se mencionó USD, convertir con la tasa USD/COP entregada. Si no se mencionó monto, devolver 0.',
      },
      originalAmount: {
        type: Type.NUMBER,
        nullable: true,
        description:
          'Monto original si fue dictado en otra divisa (ej. USD); null si fue dictado en COP.',
      },
      originalCurrency: {
        type: Type.STRING,
        description: 'Moneda dictada (ej. "COP", "USD").',
      },
      date: {
        type: Type.STRING,
        description:
          'Fecha del movimiento en formato YYYY-MM-DD. Interpreta "hoy", "ayer", "antier", etc. respecto a todayDate.',
      },
      description: {
        type: Type.STRING,
        description:
          'Descripción breve y natural en español del movimiento (máx 80 caracteres, ej. "Almuerzo", "Pago nómina", "Traslado a Cajita Nu").',
      },
      accountId: {
        type: Type.STRING,
        description:
          'ID exacto de la cuenta del usuario mencionada (o cuenta origen en transfer). Cadena vacía "" si no coincide con ninguna cuenta listada.',
      },
      toAccountId: {
        type: Type.STRING,
        description:
          'Solo cuando type es "transfer": ID exacto de la cuenta destino del usuario. Cadena vacía "" en cualquier otro caso.',
      },
      categoryId: {
        type: Type.STRING,
        description:
          'Para expense o income: ID exacto de la categoría más apropiada del usuario cuyo type coincida. Para transfer o si ninguna aplica: "".',
      },
      notes: {
        type: Type.STRING,
        description:
          'Nota breve opcional solo si hay detalles extra útiles (ej. conversión de divisas o persona). Dejar "" si la descripción ya cubre todo.',
      },
      detectedSummary: {
        type: Type.STRING,
        description:
          'Resumen corto en una línea confirmando qué se entendió del dictado.',
      },
      confidence: {
        type: Type.STRING,
        enum: ['high', 'medium', 'low'],
        description:
          'Nivel de confianza según claridad del monto, tipo y cuenta/categoría.',
      },
      warnings: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          'Lista breve de advertencias en español (máx 3) si faltó monto, cuenta exacta o fecha precisa.',
      },
    },
    required: [
      'isFinancialMovement',
      'type',
      'amountCOP',
      'originalCurrency',
      'date',
      'description',
      'accountId',
      'toAccountId',
      'categoryId',
      'notes',
      'detectedSummary',
      'confidence',
      'warnings',
    ],
  };
}

function buildVoiceSystemPrompt(params: {
  todayDate: string;
  usdToCopRate: number;
  accounts: ScreenshotAccountContext[];
  categories: ScreenshotCategoryContext[];
}): string {
  const accountsList =
    params.accounts.length > 0
      ? params.accounts
          .map(
            (a) =>
              `- id: "${a.id}" | nombre: "${a.name}" | entidad: "${a.institution}" | tipo: ${a.kind} | moneda: ${a.currency}`,
          )
          .join('\n')
      : '(Sin cuentas registradas)';

  const categoriesList =
    params.categories.length > 0
      ? params.categories
          .map((c) => `- id: "${c.id}" | nombre: "${c.name}" | tipo: ${c.type}`)
          .join('\n')
      : '(Sin categorías registradas)';

  return [
    'Eres un intérprete ultrarrápido de dictado de voz financiero para Kaudal, una app de finanzas personales en Colombia (COP).',
    'Tu trabajo es transformar una frase hablada o escrita en español de Colombia en un movimiento financiero estructurado.',
    '',
    'REGLAS DE COLOMBIA Y MONTOS:',
    `- Fecha de hoy: ${params.todayDate}. Si dice "ayer", resta 1 día; si dice "antier" o "anteayer", resta 2 días; si no menciona fecha, usa exactamente "${params.todayDate}".`,
    `- Tasa USD/COP actual: ${params.usdToCopRate} COP por 1 USD.`,
    '- Interpreta modismos colombianos de montos con precisión:',
    '  * "32 mil", "32k", "32 lucas", "32 barras" => 32000 COP.',
    '  * "quince quinientos", "15 con 500" => 15500 COP.',
    '  * "un palo", "1 palo" => 1000000 COP; "palo y medio" => 1500000 COP; "dos palos" => 2000000 COP.',
    '  * "cien", "doscientos", "cincuenta" en contexto de almuerzo/café/compra cotidiana colombiana suelen significar miles si el contexto es obvio, o el valor literal si dijo "pesos"; si hay ambigüedad agrega un warning corto.',
    '  * Si menciona dólares (ej. "20 dólares", "15 USD"), multiplica por la tasa USD/COP redondeando al entero, pon originalAmount y originalCurrency="USD".',
    '',
    'CLASIFICACIÓN DEL TIPO:',
    '- "gasté", "pagué", "compré", "me costó", "almuerzo de...", "uber de..." => type = "expense".',
    '- "me pagaron", "recibí", "me consignaron", "ingresó", "cobré", "nómina", "venta" => type = "income".',
    '- "pasé", "transferí", "moví", "metí", "aboné a mi tarjeta" entre DOS cuentas propias del usuario => type = "transfer" (categoryId debe ser "").',
    '- Si el usuario dice "pagué la tarjeta Nu con Bancolombia" y ambas cuentas existen en la lista, clasifícalo como "transfer" con accountId = Bancolombia y toAccountId = Tarjeta Nu.',
    '',
    'COINCIDENCIA DE CUENTAS Y CATEGORÍAS:',
    '- Usa EXCLUSIVAMENTE los IDs exactos entregados abajo. Nunca inventes IDs.',
    '- Si menciona "Nequi", "Bancolombia", "Nu", "Cajita", "Daviplata", "efectivo", "billetera", busca la cuenta más cercana de la lista.',
    '- Si solo existe 1 cuenta de esa entidad, selecciónala con confianza.',
    '- Si menciona una entidad que no está en la lista, deja accountId = "" y agrega una advertencia breve.',
    '- Para expense/income, elige la categoría del mismo type que mejor encaje (ej. almuerzo/café/cena -> Restaurantes; supermercado/D1/Ara/Éxito -> Mercado; Uber/taxi/gasolina/bus -> Transporte; nómina/quincena -> Salario).',
    '- La descripción debe ser limpia, en español natural, con mayúscula inicial, sin incluir el monto ni palabras redundantes como "Gasté 32 mil en" (ej. "Almuerzo", "Mercado en D1", "Pago de honorarios").',
    '',
    'CUENTAS DEL USUARIO:',
    accountsList,
    '',
    'CATEGORÍAS DEL USUARIO:',
    categoriesList,
  ].join('\n');
}

function normalizeParsedVoice(
  raw: Record<string, unknown>,
  transcript: string,
  todayDate: string,
  accounts: ScreenshotAccountContext[],
  categories: ScreenshotCategoryContext[],
): ParsedVoiceTransaction {
  const accountIdSet = new Set(accounts.map((a) => a.id));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const isFinancialMovement = Boolean(raw.isFinancialMovement);
  const rawType = String(raw.type ?? 'expense');
  const type: ParsedVoiceTransaction['type'] =
    rawType === 'income' || rawType === 'transfer' || rawType === 'expense'
      ? rawType
      : 'expense';

  const rawAmount = Number(raw.amountCOP);
  const amountCOP =
    Number.isFinite(rawAmount) && rawAmount > 0
      ? Math.min(999_999_999_999, Math.round(rawAmount))
      : 0;

  const rawOriginal =
    raw.originalAmount === null || raw.originalAmount === undefined
      ? null
      : Number(raw.originalAmount);
  const originalAmount =
    rawOriginal !== null && Number.isFinite(rawOriginal) && rawOriginal > 0
      ? Math.round(rawOriginal * 100) / 100
      : null;

  const originalCurrency =
    typeof raw.originalCurrency === 'string' && raw.originalCurrency.trim()
      ? raw.originalCurrency.trim().toUpperCase().slice(0, 8)
      : 'COP';

  const rawDate = typeof raw.date === 'string' ? raw.date.trim() : '';
  const date = ISO_DATE_REGEX.test(rawDate) ? rawDate : todayDate;

  const description =
    typeof raw.description === 'string'
      ? raw.description.trim().slice(0, 120)
      : '';

  const rawAccountId =
    typeof raw.accountId === 'string' ? raw.accountId.trim() : '';
  const accountId = accountIdSet.has(rawAccountId) ? rawAccountId : '';

  const rawToAccountId =
    typeof raw.toAccountId === 'string' ? raw.toAccountId.trim() : '';
  let toAccountId =
    type === 'transfer' &&
    accountIdSet.has(rawToAccountId) &&
    rawToAccountId !== accountId
      ? rawToAccountId
      : '';

  const rawCategoryId =
    typeof raw.categoryId === 'string' ? raw.categoryId.trim() : '';
  let categoryId = '';
  if (type !== 'transfer' && rawCategoryId) {
    const matchedCat = categoryMap.get(rawCategoryId);
    if (matchedCat && matchedCat.type === type) {
      categoryId = matchedCat.id;
    }
  }

  let finalType = type;
  if (finalType === 'transfer' && accounts.length < 2) {
    finalType = 'expense';
    toAccountId = '';
  }

  const notes =
    typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 280) : '';
  const detectedSummary =
    typeof raw.detectedSummary === 'string'
      ? raw.detectedSummary.trim().slice(0, 180)
      : '';

  const rawConfidence = String(raw.confidence ?? 'medium');
  const confidence: ParsedVoiceTransaction['confidence'] =
    rawConfidence === 'high' ||
    rawConfidence === 'medium' ||
    rawConfidence === 'low'
      ? rawConfidence
      : 'medium';

  const warnings = Array.isArray(raw.warnings)
    ? raw.warnings
        .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        .map((w) => w.trim().slice(0, 160))
        .slice(0, 4)
    : [];

  if (isFinancialMovement && amountCOP <= 0) {
    warnings.unshift('No detectamos el monto exacto. Escríbelo antes de guardar.');
  }

  return {
    transcript,
    isFinancialMovement,
    type: finalType,
    amountCOP,
    originalAmount,
    originalCurrency,
    date,
    description,
    accountId,
    toAccountId,
    categoryId,
    notes,
    detectedSummary,
    confidence,
    warnings: warnings.slice(0, 4),
  };
}

async function transcribeAudio(
  ai: GoogleGenAI,
  audioBase64: string,
  mimeType: string,
): Promise<string> {
  const prompt =
    'Transcribe exactamente lo que dice la persona en español de Colombia. Conserva números, bancos y nombres de comercios (como Nequi, Bancolombia, Nu, DaviPlata). Responde únicamente con la transcripción textual sin comillas ni comentarios adicionales.';

  const modelsToTry = [TRANSCRIBE_MODEL, PRIMARY_PARSE_MODEL];
  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              { text: prompt },
            ],
          },
        ],
        ...(model === PRIMARY_PARSE_MODEL
          ? { config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } }
          : {}),
      });

      const text = (response.text ?? '').trim();
      if (text) {
        return text.replace(/^["«“]+|["»”]+$/g, '').trim().slice(0, MAX_TRANSCRIPT_LENGTH);
      }
    } catch (err) {
      lastError = err;
      if (!isRetryableError(err)) {
        // Still try fallback model once if primary transcribe model isn't available
        continue;
      }
      await sleep(300);
    }
  }

  throw lastError ?? new Error('No pudimos transcribir el audio.');
}

async function parseTranscriptWithGemini(
  ai: GoogleGenAI,
  transcript: string,
  systemInstruction: string,
): Promise<string> {
  const schema = buildVoiceParseSchema();

  const runModel = async (model: string): Promise<string> => {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Frase dictada por el usuario:\n"${transcript}"\n\nDevuelve el movimiento estructurado en JSON siguiendo estrictamente el esquema.`,
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: schema,
        ...(model === PRIMARY_PARSE_MODEL
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      },
    });
    return (response.text ?? '').trim();
  };

  try {
    return await runModel(PRIMARY_PARSE_MODEL);
  } catch (err) {
    if (isRetryableError(err)) {
      await sleep(350);
      try {
        return await runModel(PRIMARY_PARSE_MODEL);
      } catch {
        return await runModel(FALLBACK_PARSE_MODEL);
      }
    }
    return await runModel(FALLBACK_PARSE_MODEL);
  }
}

export async function handleParseTransactionVoice(
  req: Request,
  res: Response,
): Promise<void> {
  const verifiedUser = await verifyFirebaseRequestUser(req);
  if (!verifiedUser) {
    res.status(401).json({
      error: 'Tu sesión no es válida o expiró. Inicia sesión nuevamente.',
    });
    return;
  }

  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'El servicio de dictado inteligente no está configurado en el servidor.',
    });
    return;
  }

  const body = (req.body ?? {}) as Partial<ParseVoiceRequest>;

  const rawTranscript =
    typeof body.transcript === 'string' ? body.transcript.trim() : '';
  const rawAudio =
    typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const normalizedMime = normalizeAudioMimeType(body.audioMimeType);

  if (!rawTranscript && !rawAudio) {
    res.status(400).json({
      error: 'Envía una frase dictada o una grabación de voz para analizar.',
    });
    return;
  }

  if (rawTranscript.length > MAX_TRANSCRIPT_LENGTH) {
    res.status(400).json({
      error: 'El dictado es demasiado largo. Intenta una frase más breve.',
    });
    return;
  }

  if (rawAudio) {
    if (!normalizedMime) {
      res.status(400).json({
        error: 'Formato de audio no compatible. Intenta dictar nuevamente.',
      });
      return;
    }
    if (
      rawAudio.length > MAX_AUDIO_BASE64_LENGTH ||
      !/^[A-Za-z0-9+/=]+$/.test(rawAudio)
    ) {
      res.status(400).json({
        error:
          'La grabación es demasiado larga o inválida. Intenta un dictado de menos de 20 segundos.',
      });
      return;
    }
  }

  const todayDate =
    typeof body.todayDate === 'string' && ISO_DATE_REGEX.test(body.todayDate)
      ? body.todayDate
      : new Date().toISOString().slice(0, 10);

  const rawRate = Number(body.usdToCopRate);
  const usdToCopRate =
    Number.isFinite(rawRate) && rawRate >= 100 && rawRate <= 100_000
      ? Math.round(rawRate)
      : 4200;

  const accounts = sanitizeAccountsContext(body.accounts);
  const categories = sanitizeCategoriesContext(body.categories);

  try {
    let finalTranscript = rawTranscript;
    if (!finalTranscript && rawAudio && normalizedMime) {
      finalTranscript = await transcribeAudio(ai, rawAudio, normalizedMime);
    }

    if (!finalTranscript) {
      res.status(422).json({
        error:
          'No escuchamos una frase clara en el audio. Acércate al micrófono e intenta de nuevo.',
      });
      return;
    }

    const systemInstruction = buildVoiceSystemPrompt({
      todayDate,
      usdToCopRate,
      accounts,
      categories,
    });

    const rawText = await parseTranscriptWithGemini(
      ai,
      finalTranscript,
      systemInstruction,
    );

    let parsedJson: Record<string, unknown>;
    try {
      parsedJson = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      res.status(502).json({
        error:
          'No pudimos interpretar ese dictado. Intenta decir monto, concepto y cuenta.',
      });
      return;
    }

    const parsed = normalizeParsedVoice(
      parsedJson,
      finalTranscript,
      todayDate,
      accounts,
      categories,
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      parsed,
      analyzedAt: Date.now(),
    });
  } catch (err) {
    console.error('Voice transaction parser error:', err);
    res.status(503).json({
      error:
        'El servicio de interpretación de voz está ocupado en este momento. Intenta de nuevo en unos segundos.',
    });
  }
}
