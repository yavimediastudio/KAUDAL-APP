import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { parseTransactionVoice } from '../services/voiceService';
import {
  SCHEMA_LIMITS,
  type AutoCategorizationRule,
  type Category,
  type FinancialAccount,
  type TransactionInput,
  type TransactionType,
} from '../types/finance';
import type { ParsedVoiceTransaction } from '../types/voice';
import { matchAutoRule } from '../utils/autoRules';
import {
  formatCOP,
  formatCOPDigits,
  getTodayDateKey,
  parseCOPInput,
} from '../utils/format';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('No se pudo codificar el audio grabado.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}

const EXAMPLE_PHRASES = [
  'Gasté 32 mil en almuerzo con Nequi',
  'Me pagaron 500 mil de honorarios en Bancolombia',
  'Pasé 200 mil de Bancolombia a Cajita Nu',
];

type VoicePhase = 'idle' | 'listening' | 'parsing' | 'review' | 'saved';

const AUTOSAVE_STORAGE_KEY = 'caudal_voice_autosave_v1';

interface VoiceTransactionModalProps {
  open: boolean;
  categories: Category[];
  accounts: FinancialAccount[];
  autoRules?: AutoCategorizationRule[];
  usdToCopRate: number;
  onClose: () => void;
  onSave: (input: TransactionInput) => Promise<void>;
}

export function VoiceTransactionModal({
  open,
  categories,
  accounts,
  autoRules = [],
  usdToCopRate,
  onClose,
  onSave,
}: VoiceTransactionModalProps) {
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(AUTOSAVE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [savedSummary, setSavedSummary] = useState<{
    type: TransactionType;
    amount: number;
    description: string;
    detail: string;
  } | null>(null);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [quickTextInput, setQuickTextInput] = useState('');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [usingMediaRecorder, setUsingMediaRecorder] = useState(false);

  // Parsed & editable review fields
  const [parsedResult, setParsedResult] =
    useState<ParsedVoiceTransaction | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [date, setDate] = useState(getTodayDateKey());
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const transcriptBufferRef = useRef('');
  const recordingTimerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const startVoiceCaptureRef = useRef<() => void>(() => {});
  const autoSaveRef = useRef(autoSaveEnabled);
  autoSaveRef.current = autoSaveEnabled;

  const toggleAutoSave = () => {
    setAutoSaveEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const canTransfer = accounts.length >= 2;

  const filteredCategories = useMemo(
    () =>
      txType === 'transfer'
        ? []
        : categories.filter((c) => c.type === txType),
    [categories, txType],
  );

  const stopActiveCapture = useCallback((cancel = false) => {
    cancelledRef.current = cancel;

    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        if (cancel) recognitionRef.current.abort();
        else recognitionRef.current.stop();
      } catch {
        // Ignore already stopped state
      }
      recognitionRef.current = null;
    }

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore already stopped state
      }
    }
    if (cancel && mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const populateReviewFromParsed = useCallback(
    (parsed: ParsedVoiceTransaction) => {
      setParsedResult(parsed);
      const nextType: TransactionType =
        parsed.type === 'transfer' && accounts.length < 2
          ? 'expense'
          : parsed.type;
      setTxType(nextType);
      setAmountInput(
        parsed.amountCOP > 0
          ? formatCOPDigits(String(Math.round(parsed.amountCOP)))
          : '',
      );
      setDescription(parsed.description || parsed.transcript.slice(0, 80));
      setDate(parsed.date || getTodayDateKey());
      setNotes(parsed.notes || '');

      if (nextType === 'transfer') {
        setCategoryId('');
        const origin =
          parsed.accountId && accounts.some((a) => a.id === parsed.accountId)
            ? parsed.accountId
            : (accounts[0]?.id ?? '');
        const dest =
          parsed.toAccountId &&
          parsed.toAccountId !== origin &&
          accounts.some((a) => a.id === parsed.toAccountId)
            ? parsed.toAccountId
            : (accounts.find((a) => a.id !== origin)?.id ?? '');
        setAccountId(origin);
        setToAccountId(dest);
      } else {
        const matchingCats = categories.filter((c) => c.type === nextType);
        const ruleHit = matchAutoRule(
          `${parsed.description} ${parsed.transcript}`,
          nextType,
          autoRules,
          categories,
          accounts,
        );
        const validCat = ruleHit
          ? ruleHit.categoryId
          : parsed.categoryId &&
              matchingCats.some((c) => c.id === parsed.categoryId)
            ? parsed.categoryId
            : (matchingCats[0]?.id ?? '');
        setCategoryId(validCat);
        const resolvedAccountId =
          parsed.accountId && accounts.some((a) => a.id === parsed.accountId)
            ? parsed.accountId
            : ruleHit?.accountId || '';
        setAccountId(resolvedAccountId);
        setToAccountId('');
      }
    },
    [accounts, autoRules, categories],
  );

  const analyzeInput = useCallback(
    async (payload: {
      transcript?: string;
      audioBase64?: string;
      audioMimeType?: string;
    }) => {
      setError(null);
      setPhase('parsing');
      try {
        const parsed = await parseTransactionVoice({
          ...payload,
          usdToCopRate,
          accounts,
          categories,
        });

        if (!parsed.isFinancialMovement && parsed.amountCOP <= 0) {
          setError(
            `Escuchamos "${parsed.transcript}", pero no identificamos un movimiento financiero. Prueba decir algo como "gasté 32 mil en almuerzo con Nequi".`,
          );
          setPhase('idle');
          return;
        }

        populateReviewFromParsed(parsed);

        // Optional 1-tap instant auto-save when high-confidence & complete
        if (
          autoSaveRef.current &&
          parsed.isFinancialMovement &&
          parsed.confidence === 'high' &&
          parsed.amountCOP >= SCHEMA_LIMITS.AMOUNT_MIN &&
          parsed.amountCOP <= SCHEMA_LIMITS.AMOUNT_MAX &&
          parsed.description.trim().length > 0 &&
          parsed.warnings.length === 0
        ) {
          let instantPayload: TransactionInput | null = null;
          let detail = '';

          if (parsed.type === 'transfer') {
            const origin = accounts.find((a) => a.id === parsed.accountId);
            const dest = accounts.find((a) => a.id === parsed.toAccountId);
            if (origin && dest && origin.id !== dest.id) {
              instantPayload = {
                type: 'transfer',
                amount: parsed.amountCOP,
                categoryId: '',
                categoryName: 'Entre cuentas',
                accountId: origin.id,
                accountName: origin.name,
                toAccountId: dest.id,
                toAccountName: dest.name,
                description: parsed.description.trim(),
                date: parsed.date || getTodayDateKey(),
                notes: parsed.notes || '',
              };
              detail = `${origin.name} → ${dest.name}`;
            }
          } else {
            const ruleHit = matchAutoRule(
              `${parsed.description} ${parsed.transcript}`,
              parsed.type,
              autoRules,
              categories,
              accounts,
            );
            const cat = ruleHit
              ? categories.find((c) => c.id === ruleHit.categoryId)
              : categories.find(
                  (c) => c.id === parsed.categoryId && c.type === parsed.type,
                );
            const acc = parsed.accountId
              ? accounts.find((a) => a.id === parsed.accountId)
              : ruleHit?.accountId
                ? accounts.find((a) => a.id === ruleHit.accountId)
                : null;
            if (cat) {
              instantPayload = {
                type: parsed.type,
                amount: parsed.amountCOP,
                categoryId: cat.id,
                categoryName: cat.name,
                accountId: acc?.id ?? '',
                accountName: acc?.name ?? '',
                description: parsed.description.trim(),
                date: parsed.date || getTodayDateKey(),
                notes: parsed.notes || '',
              };
              detail = [cat.name, acc?.name].filter(Boolean).join(' · ');
            }
          }

          if (instantPayload) {
            setSaving(true);
            try {
              await onSave(instantPayload);
              setSavedSummary({
                type: instantPayload.type,
                amount: instantPayload.amount,
                description: instantPayload.description,
                detail,
              });
              setPhase('saved');
              setSaving(false);
              return;
            } catch {
              setSaving(false);
              // Fall back to manual review screen so user never loses parsed data
            }
          }
        }

        setPhase('review');
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No pudimos interpretar tu dictado. Intenta nuevamente.',
        );
        setPhase('idle');
      }
    },
    [accounts, autoRules, categories, onSave, populateReviewFromParsed, usdToCopRate],
  );

  const startMediaRecorderListening = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        'Tu navegador no permite grabación de micrófono aquí. Puedes escribir la frase rápida abajo.',
      );
      setPhase('idle');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelledRef.current = false;

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      setUsingMediaRecorder(true);
      setRecordingSeconds(0);
      setLiveTranscript('');
      setPhase('listening');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (recordingTimerRef.current !== null) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;

        if (cancelledRef.current) return;

        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        audioChunksRef.current = [];

        if (blob.size < 400) {
          setError('No detectamos audio suficiente. Intenta hablar un poco más cerca.');
          setPhase('idle');
          return;
        }

        void blobToBase64(blob)
          .then((audioBase64) =>
            analyzeInput({
              audioBase64,
              audioMimeType: blob.type || 'audio/webm',
            }),
          )
          .catch(() => {
            setError('No pudimos procesar el audio grabado.');
            setPhase('idle');
          });
      };

      recorder.start();
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 24) {
            stopActiveCapture(false);
            return 25;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setError(
        'No tenemos permiso para usar el micrófono. Habilítalo en tu navegador o escribe tu frase rápida abajo.',
      );
      setPhase('idle');
    }
  }, [analyzeInput, stopActiveCapture]);

  const startVoiceCapture = useCallback(() => {
    setError(null);
    setParsedResult(null);
    setLiveTranscript('');
    transcriptBufferRef.current = '';
    cancelledRef.current = false;

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      void startMediaRecorderListening();
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'es-CO';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognitionRef.current = recognition;
      setUsingMediaRecorder(false);
      setRecordingSeconds(0);
      setPhase('listening');

      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      let finalPieces = '';

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalPieces += `${text} `;
          } else {
            interim += text;
          }
        }
        const combined = `${finalPieces}${interim}`.trim();
        transcriptBufferRef.current = combined;
        setLiveTranscript(combined);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (recordingTimerRef.current !== null) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        recognitionRef.current = null;
        if (cancelledRef.current) return;

        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed'
        ) {
          setError(
            'El acceso al micrófono está bloqueado. Actívalo en el navegador o usa la barra rápida de dictado escrito.',
          );
          setPhase('idle');
          return;
        }
        if (event.error === 'no-speech') {
          setError('No escuchamos voz. Toca el micrófono e intenta de nuevo.');
          setPhase('idle');
          return;
        }
        // Fallback smoothly to MediaRecorder on browser speech engine failure
        void startMediaRecorderListening();
      };

      recognition.onend = () => {
        if (recordingTimerRef.current !== null) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        recognitionRef.current = null;
        if (cancelledRef.current) return;

        const captured = transcriptBufferRef.current.trim();
        if (captured) {
          void analyzeInput({ transcript: captured });
        } else {
          setPhase((prev) => (prev === 'listening' ? 'idle' : prev));
        }
      };

      recognition.start();
    } catch {
      void startMediaRecorderListening();
    }
  }, [analyzeInput, startMediaRecorderListening]);

  startVoiceCaptureRef.current = startVoiceCapture;

  // Reset modal ONLY when open transitions (never on background price/account updates)
  useEffect(() => {
    if (!open) {
      stopActiveCapture(true);
      setPhase('idle');
      setError(null);
      setLiveTranscript('');
      setQuickTextInput('');
      setParsedResult(null);
      setSavedSummary(null);
      setSaving(false);
      return;
    }

    setError(null);
    setParsedResult(null);
    setSavedSummary(null);
    setLiveTranscript('');
    setQuickTextInput('');
    setSaving(false);
    setDate(getTodayDateKey());
    // Auto-start listening for true 1-tap voice capture experience
    startVoiceCaptureRef.current();

    return () => {
      stopActiveCapture(true);
    };
  }, [open, stopActiveCapture]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        stopActiveCapture(true);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose, stopActiveCapture]);

  if (!open) return null;

  const handleTypeSwitch = (nextType: TransactionType) => {
    setTxType(nextType);
    setError(null);
    if (nextType === 'transfer') {
      setCategoryId('');
      const origin = accountId || accounts[0]?.id || '';
      setAccountId(origin);
      if (!toAccountId || toAccountId === origin) {
        setToAccountId(accounts.find((a) => a.id !== origin)?.id ?? '');
      }
    } else {
      setToAccountId('');
      const cats = categories.filter((c) => c.type === nextType);
      if (!cats.some((c) => c.id === categoryId)) {
        setCategoryId(cats[0]?.id ?? '');
      }
    }
  };

  const handleQuickTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = quickTextInput.trim();
    if (!cleaned) return;
    stopActiveCapture(true);
    setLiveTranscript(cleaned);
    void analyzeInput({ transcript: cleaned });
  };

  const persistMovement = async (dictateAnother: boolean) => {
    setError(null);
    const amount = parseCOPInput(amountInput);
    const trimmedDesc = description.trim();

    if (amount < SCHEMA_LIMITS.AMOUNT_MIN || amount > SCHEMA_LIMITS.AMOUNT_MAX) {
      setError('Ingresa un monto válido mayor a $ 0.');
      return;
    }
    if (!trimmedDesc) {
      setError('Escribe una breve descripción del movimiento.');
      return;
    }

    let payload: TransactionInput;
    if (txType === 'transfer') {
      const originAcc = accounts.find((a) => a.id === accountId);
      const destAcc = accounts.find((a) => a.id === toAccountId);
      if (!originAcc || !destAcc) {
        setError('Selecciona la cuenta de origen y la cuenta destino.');
        return;
      }
      if (originAcc.id === destAcc.id) {
        setError('La cuenta origen y destino deben ser diferentes.');
        return;
      }
      payload = {
        type: 'transfer',
        amount,
        categoryId: '',
        categoryName: 'Entre cuentas',
        accountId: originAcc.id,
        accountName: originAcc.name,
        toAccountId: destAcc.id,
        toAccountName: destAcc.name,
        description: trimmedDesc,
        date,
        notes: notes.trim(),
      };
    } else {
      const cat = filteredCategories.find((c) => c.id === categoryId);
      if (!cat) {
        setError('Selecciona una categoría antes de guardar.');
        return;
      }
      const acc = accountId ? accounts.find((a) => a.id === accountId) : null;
      payload = {
        type: txType,
        amount,
        categoryId: cat.id,
        categoryName: cat.name,
        accountId: acc?.id ?? '',
        accountName: acc?.name ?? '',
        description: trimmedDesc,
        date,
        notes: notes.trim(),
      };
    }

    setSaving(true);
    try {
      await onSave(payload);
      if (dictateAnother) {
        setSaving(false);
        setQuickTextInput('');
        startVoiceCapture();
      } else {
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar el movimiento. Intenta de nuevo.',
      );
      setSaving(false);
    }
  };

  const handleReviewSubmit = (e: FormEvent) => {
    e.preventDefault();
    void persistMovement(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#1C1917]/40 backdrop-blur-[1px]"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) {
            stopActiveCapture(true);
            onClose();
          }
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full sm:max-w-lg bg-white border border-[#E5DFD5] rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0">
              <Mic className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="voice-modal-title"
                className="font-editorial text-lg font-medium text-[#1C1917] leading-tight"
              >
                Registro rápido por voz
              </h2>
              <p className="text-xs text-[#6B645C]">
                Dicta monto, concepto y cuenta en una sola frase
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopActiveCapture(true);
              onClose();
            }}
            disabled={saving}
            aria-label="Cerrar dictado por voz"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Phase: Idle or Listening */}
          {(phase === 'idle' || phase === 'listening') && (
            <div className="space-y-5">
              <div className="flex flex-col items-center text-center py-3 space-y-3">
                {phase === 'listening' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => stopActiveCapture(false)}
                      aria-label="Detener grabación y analizar"
                      className="relative w-20 h-20 rounded-full bg-[#B91C1C] hover:bg-[#991B1B] text-white flex items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer"
                    >
                      <span
                        className="absolute inset-0 rounded-full border-2 border-[#B91C1C]/40 animate-ping"
                        aria-hidden="true"
                      />
                      <Square className="w-7 h-7 fill-current relative z-10" />
                    </button>

                    <div className="space-y-1">
                      <p className="text-sm font-medium text-[#1C1917]">
                        {usingMediaRecorder
                          ? `Grabando audio... 0:${String(recordingSeconds).padStart(2, '0')}`
                          : 'Escuchando... habla con naturalidad'}
                      </p>
                      <p className="text-xs text-[#6B645C]">
                        Toca el botón rojo cuando termines
                      </p>
                    </div>

                    {liveTranscript && (
                      <div className="w-full p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] text-sm text-[#1C1917] italic">
                        “{liveTranscript}”
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={startVoiceCapture}
                      aria-label="Iniciar dictado por voz"
                      className="w-20 h-20 rounded-full bg-[#1B4D3E] hover:bg-[#143D31] text-white flex items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer"
                    >
                      <Mic className="w-8 h-8" />
                    </button>

                    <div className="space-y-1">
                      <p className="text-sm font-medium text-[#1C1917]">
                        Toca el micrófono para dictar
                      </p>
                      <p className="text-xs text-[#6B645C]">
                        Entiende pesos colombianos, “mil”, “lucas”, “palos”, bancos y fechas
                      </p>
                    </div>
                  </>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#B91C1C]/[0.06] border border-[#B91C1C]/20 flex items-start gap-2.5 text-xs text-[#B91C1C]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Quick text dictation fallback */}
              <form
                onSubmit={handleQuickTextSubmit}
                className="pt-3 border-t border-[#EFEAE1] space-y-2"
              >
                <label
                  htmlFor="voice-quick-text"
                  className="block text-xs font-medium text-[#6B645C]"
                >
                  O escríbelo en una línea rápida
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="voice-quick-text"
                    type="text"
                    maxLength={240}
                    placeholder="Ej. Gasté 32 mil en almuerzo con Nequi"
                    value={quickTextInput}
                    onChange={(e) => setQuickTextInput(e.target.value)}
                    className="flex-1 h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={!quickTextInput.trim()}
                    aria-label="Interpretar frase"
                    className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-40 rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Crear</span>
                  </button>
                </div>
              </form>

              {/* Tappable example phrases */}
              <div className="space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#8C847A]">
                  Ejemplos que puedes decir o tocar
                </p>
                <div className="flex flex-col gap-1.5">
                  {EXAMPLE_PHRASES.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => {
                        stopActiveCapture(true);
                        setLiveTranscript(phrase);
                        void analyzeInput({ transcript: phrase });
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#EFEAE1] rounded-lg transition-colors cursor-pointer"
                    >
                      <span className="truncate">“{phrase}”</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#8C847A] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional 1-tap instant auto-save toggle */}
              <div className="pt-3 border-t border-[#EFEAE1] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#1C1917] inline-flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
                    Guardado instantáneo sin confirmar
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-0.5">
                    Crea el movimiento al instante cuando el monto y la categoría se entiendan con claridad.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoSaveEnabled}
                  onClick={toggleAutoSave}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    autoSaveEnabled ? 'bg-[#1B4D3E]' : 'bg-[#D6CEC2]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                      autoSaveEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Phase: Instant Saved Confirmation */}
          {phase === 'saved' && savedSummary && (
            <div className="py-6 flex flex-col items-center text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#166534]/10 text-[#166534] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#166534]">
                  Movimiento guardado al instante
                </p>
                <p className="font-editorial text-2xl font-medium num-tabular text-[#1C1917]">
                  {formatCOP(savedSummary.amount, { type: savedSummary.type })}
                </p>
                <p className="text-sm font-medium text-[#1C1917]">
                  {savedSummary.description}
                </p>
                {savedSummary.detail && (
                  <p className="text-xs text-[#6B645C]">{savedSummary.detail}</p>
                )}
              </div>

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSavedSummary(null);
                    setQuickTextInput('');
                    startVoiceCapture();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#EFEAE1] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  Dictar otro
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
                >
                  Listo
                </button>
              </div>
            </div>
          )}

          {/* Phase: Parsing */}
          {phase === 'parsing' && (
            <div className="py-10 flex flex-col items-center text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#1B4D3E] animate-spin" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-[#1C1917]">
                  Interpretando tu movimiento...
                </p>
                {liveTranscript && (
                  <p className="text-xs text-[#6B645C] max-w-sm italic">
                    “{liveTranscript}”
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Phase: Review & 1-Tap Save */}
          {phase === 'review' && parsedResult && (
            <form onSubmit={handleReviewSubmit} className="space-y-4">
              {/* Heard transcript banner */}
              <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#8C847A]">
                    Entendimos de tu dictado
                  </p>
                  <p className="text-sm text-[#1C1917] mt-0.5 italic">
                    “{parsedResult.transcript}”
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startVoiceCapture}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1B4D3E] hover:bg-[#EFEAE1] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Repetir
                </button>
              </div>

              {parsedResult.warnings.length > 0 && (
                <div className="p-3 rounded-lg bg-[#B45309]/[0.06] border border-[#B45309]/25 space-y-1">
                  {parsedResult.warnings.map((w, idx) => (
                    <p
                      key={idx}
                      className="text-xs text-[#B45309] flex items-start gap-1.5"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {/* Movement Type Switcher */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#F3EFE8] border border-[#E5DFD5]">
                {(
                  [
                    { id: 'expense', label: 'Gasto' },
                    { id: 'income', label: 'Ingreso' },
                    { id: 'transfer', label: 'Entre cuentas' },
                  ] as const
                ).map((item) => {
                  const disabled = item.id === 'transfer' && !canTransfer;
                  const active = txType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleTypeSwitch(item.id)}
                      className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-white text-[#1C1917] shadow-2xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Amount + Date Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="voice-amount"
                    className="block text-xs font-medium text-[#6B645C] mb-1"
                  >
                    Monto (COP)
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-base font-medium text-[#6B645C] select-none">
                      $
                    </span>
                    <input
                      id="voice-amount"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={amountInput}
                      onChange={(e) =>
                        setAmountInput(formatCOPDigits(e.target.value))
                      }
                      placeholder="0"
                      className="w-full h-11 pl-8 pr-12 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-semibold num-tabular text-[#1C1917] outline-none"
                    />
                    <span className="absolute right-3 text-xs text-[#8C847A] select-none">
                      COP
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <label
                    htmlFor="voice-date"
                    className="block text-xs font-medium text-[#6B645C] mb-1"
                  >
                    Fecha
                  </label>
                  <input
                    id="voice-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label
                  htmlFor="voice-description"
                  className="block text-xs font-medium text-[#6B645C] mb-1"
                >
                  Descripción
                </label>
                <input
                  id="voice-description"
                  type="text"
                  maxLength={SCHEMA_LIMITS.DESCRIPTION_MAX}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. Almuerzo"
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                />
              </div>

              {/* Category + Account(s) */}
              {txType === 'transfer' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="voice-origin-account"
                      className="block text-xs font-medium text-[#6B645C] mb-1"
                    >
                      Cuenta origen
                    </label>
                    <select
                      id="voice-origin-account"
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.institution})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="voice-dest-account"
                      className="block text-xs font-medium text-[#6B645C] mb-1"
                    >
                      Cuenta destino
                    </label>
                    <select
                      id="voice-dest-account"
                      value={toAccountId}
                      onChange={(e) => setToAccountId(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                    >
                      {accounts
                        .filter((a) => a.id !== accountId)
                        .map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({acc.institution})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="voice-category"
                      className="block text-xs font-medium text-[#6B645C] mb-1"
                    >
                      Categoría
                    </label>
                    <select
                      id="voice-category"
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                    >
                      {filteredCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="voice-account"
                      className="block text-xs font-medium text-[#6B645C] mb-1"
                    >
                      Cuenta / medio de pago
                    </label>
                    <select
                      id="voice-account"
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                    >
                      <option value="">Sin vincular a cuenta</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.institution})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {parsedResult.originalAmount &&
                parsedResult.originalCurrency !== 'COP' && (
                  <p className="text-xs text-[#6B645C]">
                    Convertido desde{' '}
                    <span className="num-tabular font-medium text-[#1C1917]">
                      {parsedResult.originalAmount} {parsedResult.originalCurrency}
                    </span>{' '}
                    a tasa{' '}
                    <span className="num-tabular">
                      {formatCOP(usdToCopRate)}/USD
                    </span>
                    .
                  </p>
                )}

              {error && (
                <p role="alert" className="text-xs text-[#B91C1C]">
                  {error}
                </p>
              )}

              {/* Actions */}
              <div className="pt-3 border-t border-[#E5DFD5] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void persistMovement(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#EFEAE1] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Guardar y dictar otro</span>
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {saving ? 'Guardando...' : 'Guardar movimiento'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
