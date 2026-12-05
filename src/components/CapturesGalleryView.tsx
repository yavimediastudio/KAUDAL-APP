import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  Images,
  Loader2,
  Maximize2,
  Plus,
  ScanLine,
  Search,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { usePrivacy } from '../context/PrivacyContext';
import {
  SCHEMA_LIMITS,
  type FinancialAccount,
  type ReceiptCapture,
  type ReceiptCaptureKind,
} from '../types/finance';
import type { StoredCaptureMedia } from '../utils/captureVaultDb';
import {
  formatCOP,
  formatCOPDigits,
  formatShortDate,
  getTodayDateKey,
  parseCOPInput,
} from '../utils/format';

export interface ManualCaptureFormMeta {
  title: string;
  date: string;
  amountCOP: number;
  accountName: string;
  summary: string;
}

interface CapturesGalleryViewProps {
  captures: ReceiptCapture[];
  mediaMap: Record<string, StoredCaptureMedia>;
  accounts: FinancialAccount[];
  loading: boolean;
  onUploadManualPhoto: (file: File, meta: ManualCaptureFormMeta) => Promise<void>;
  onAttachLocalMedia: (capture: ReceiptCapture, file: File) => Promise<void>;
  onRequestDeleteCapture: (capture: ReceiptCapture) => void;
  onOpenScanCapture: () => void;
}

type KindFilter = 'all' | ReceiptCaptureKind;

const KIND_META: Record<
  ReceiptCaptureKind,
  { label: string; plural: string; badgeClass: string }
> = {
  movement: {
    label: 'Movimiento',
    plural: 'Movimientos',
    badgeClass: 'bg-[#1B4D3E]/90 text-white',
  },
  balance_update: {
    label: 'Saldo',
    plural: 'Saldos',
    badgeClass: 'bg-[#1D4ED8]/90 text-white',
  },
  batch: {
    label: 'Lote',
    plural: 'Lotes',
    badgeClass: 'bg-[#9A3412]/90 text-white',
  },
  manual_photo: {
    label: 'Foto',
    plural: 'Fotos',
    badgeClass: 'bg-[#1C1917]/85 text-white',
  },
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function buildDownloadFilename(capture: ReceiptCapture): string {
  const safeTitle = capture.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const datePart = capture.date || getTodayDateKey();
  return `caudal-${datePart}-${safeTitle || 'captura'}.jpg`;
}

export function CapturesGalleryView({
  captures,
  mediaMap,
  accounts,
  loading,
  onUploadManualPhoto,
  onAttachLocalMedia,
  onRequestDeleteCapture,
  onOpenScanCapture,
}: CapturesGalleryViewProps) {
  usePrivacy();

  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadPanelOpen, setUploadPanelOpen] = useState(false);

  // Manual upload form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(
    null,
  );
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => getTodayDateKey());
  const [amountDisplay, setAmountDisplay] = useState('');
  const [accountName, setAccountName] = useState('');
  const [summary, setSummary] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Local media re-attach state
  const [attachingId, setAttachingId] = useState<string | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const attachTargetRef = useRef<ReceiptCapture | null>(null);

  // Lightbox modal state
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // Cleanup object URL for manual upload preview
  useEffect(() => {
    return () => {
      if (selectedPreviewUrl) {
        URL.revokeObjectURL(selectedPreviewUrl);
      }
    };
  }, [selectedPreviewUrl]);

  // Support Ctrl+V paste when upload panel is open
  useEffect(() => {
    if (!uploadPanelOpen) return;
    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const pasted = item.getAsFile();
          if (pasted) {
            event.preventDefault();
            handleSelectManualFile(pasted);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [uploadPanelOpen]);

  const handleSelectManualFile = (file: File) => {
    setUploadError(null);
    setSelectedFile(file);
    setSelectedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setTitle((prev) => {
      if (prev.trim()) return prev;
      const base = (file.name || '')
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      return base ? base.slice(0, SCHEMA_LIMITS.CAPTURE_TITLE_MAX) : 'Recibo / captura';
    });
  };

  const resetUploadForm = () => {
    setSelectedFile(null);
    setSelectedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setTitle('');
    setDate(getTodayDateKey());
    setAmountDisplay('');
    setAccountName('');
    setSummary('');
    setUploadError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleManualFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleSelectManualFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleSelectManualFile(file);
  };

  const handleSubmitManualUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Selecciona o pega una imagen antes de guardar.');
      return;
    }
    const cleanTitle = title.trim() || 'Recibo / captura';
    const parsedAmount = parseCOPInput(amountDisplay);

    setUploading(true);
    setUploadError(null);
    try {
      await onUploadManualPhoto(selectedFile, {
        title: cleanTitle,
        date: date || getTodayDateKey(),
        amountCOP: parsedAmount > 0 ? parsedAmount : 0,
        accountName: accountName.trim(),
        summary: summary.trim(),
      });
      resetUploadForm();
      setUploadPanelOpen(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No pudimos guardar esta foto. Intenta de nuevo.';
      setUploadError(
        msg.startsWith('{')
          ? 'No pudimos archivar esta foto en la nube. Intenta de nuevo.'
          : msg,
      );
    } finally {
      setUploading(false);
    }
  };

  const handleTriggerAttachLocal = (capture: ReceiptCapture) => {
    attachTargetRef.current = capture;
    if (attachInputRef.current) {
      attachInputRef.current.value = '';
      attachInputRef.current.click();
    }
  };

  const handleAttachInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = attachTargetRef.current;
    if (!file || !target) return;
    setAttachingId(target.id);
    try {
      await onAttachLocalMedia(target, file);
    } catch {
      // Handled upstream via error toast
    } finally {
      setAttachingId(null);
      attachTargetRef.current = null;
    }
  };

  const handleDownloadMedia = (
    capture: ReceiptCapture,
    media: StoredCaptureMedia,
  ) => {
    const link = document.createElement('a');
    link.href = media.dataUrl;
    link.download = buildDownloadFilename(capture);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const kindCounts = useMemo(() => {
    const counts: Record<KindFilter, number> = {
      all: captures.length,
      movement: 0,
      balance_update: 0,
      batch: 0,
      manual_photo: 0,
    };
    for (const item of captures) {
      counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    }
    return counts;
  }, [captures]);

  const storageStats = useMemo(() => {
    let localCount = 0;
    let totalBytes = 0;
    for (const item of captures) {
      const media = mediaMap[item.id];
      if (media?.dataUrl) {
        localCount += 1;
        totalBytes += media.sizeBytes || 0;
      }
    }
    return { localCount, totalBytes };
  }, [captures, mediaMap]);

  const filteredCaptures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return captures.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (!q) return true;
      const haystack = [
        item.title,
        item.entity,
        item.accountName,
        item.summary,
        item.fileName,
        item.date,
        KIND_META[item.kind].label,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [captures, kindFilter, searchQuery]);

  const lightboxIndex = useMemo(() => {
    if (!lightboxId) return -1;
    return filteredCaptures.findIndex((item) => item.id === lightboxId);
  }, [filteredCaptures, lightboxId]);

  const activeLightboxCapture =
    lightboxIndex >= 0 ? filteredCaptures[lightboxIndex] : null;
  const activeLightboxMedia = activeLightboxCapture
    ? mediaMap[activeLightboxCapture.id]
    : undefined;

  // Close lightbox if active capture was deleted
  useEffect(() => {
    if (lightboxId && lightboxIndex === -1) {
      setLightboxId(null);
      setZoomed(false);
    }
  }, [lightboxId, lightboxIndex]);

  // Keyboard navigation in lightbox
  useEffect(() => {
    if (!lightboxId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLightboxId(null);
        setZoomed(false);
      } else if (e.key === 'ArrowLeft' && filteredCaptures.length > 1) {
        e.preventDefault();
        const prevIdx =
          (lightboxIndex - 1 + filteredCaptures.length) %
          filteredCaptures.length;
        setLightboxId(filteredCaptures[prevIdx].id);
        setZoomed(false);
      } else if (e.key === 'ArrowRight' && filteredCaptures.length > 1) {
        e.preventDefault();
        const nextIdx = (lightboxIndex + 1) % filteredCaptures.length;
        setLightboxId(filteredCaptures[nextIdx].id);
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxId, lightboxIndex, filteredCaptures]);

  const filterTabs: Array<{ id: KindFilter; label: string }> = [
    { id: 'all', label: 'Todas' },
    { id: 'movement', label: 'Movimientos' },
    { id: 'balance_update', label: 'Saldos' },
    { id: 'batch', label: 'Lotes' },
    { id: 'manual_photo', label: 'Fotos' },
  ];

  return (
    <div className="space-y-6">
      {/* Hidden shared input for re-attaching local image to a cloud-synced capture */}
      <input
        ref={attachInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          void handleAttachInputChange(e);
        }}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight text-[#1C1917]">
            Capturas y recibos
          </h1>
          <p className="text-sm text-[#6B645C] max-w-2xl">
            Aquí se archivan automáticamente las fotos de recibos, comprobantes
            y capturas de saldo que subes. Las imágenes se guardan en privado en
            este dispositivo para abrirlas y descargarlas al instante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setUploadPanelOpen((prev) => !prev);
              setUploadError(null);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              uploadPanelOpen
                ? 'bg-[#F3EFE8] border-[#1B4D3E]/40 text-[#1B4D3E]'
                : 'bg-white border-[#E5DFD5] text-[#1C1917] hover:bg-[#F3EFE8]'
            }`}
          >
            {uploadPanelOpen ? (
              <>
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Cerrar subida</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                <span>Guardar foto</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenScanCapture}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ScanLine className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Escanear con IA</span>
          </button>
        </div>
      </div>

      {/* Collapsible Manual Photo Archive Form */}
      {uploadPanelOpen && (
        <form
          onSubmit={(e) => {
            void handleSubmitManualUpload(e);
          }}
          className="surface-card p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1C1917]">
                Archivar foto, factura o captura directamente
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Guarda soportes visuales en tu galería sin necesidad de crear un
                movimiento. También puedes pegar con Ctrl+V.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetUploadForm();
                setUploadPanelOpen(false);
              }}
              aria-label="Cerrar formulario"
              className="p-1 text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Dropzone / Preview */}
            <div className="lg:col-span-5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleManualFileChange}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleManualFileChange}
                className="hidden"
              />

              {selectedPreviewUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-[#E5DFD5] bg-[#F3EFE8] aspect-[4/3]">
                  <img
                    src={selectedPreviewUrl}
                    alt="Vista previa seleccionada"
                    className="w-full h-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setSelectedPreviewUrl((prev) => {
                        if (prev) URL.revokeObjectURL(prev);
                        return null;
                      });
                    }}
                    aria-label="Cambiar imagen"
                    className="absolute top-2.5 right-2.5 h-8 w-8 rounded-lg bg-[#1C1917]/80 hover:bg-[#1C1917] text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`rounded-xl border-2 border-dashed p-6 flex flex-col items-center justify-center text-center gap-3 aspect-[4/3] transition-colors ${
                    dragActive
                      ? 'border-[#1B4D3E] bg-[#1B4D3E]/5'
                      : 'border-[#D6CEC2] bg-[#FAF8F5]'
                  }`}
                >
                  <Upload className="w-6 h-6 text-[#1B4D3E]" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[#1C1917]">
                      Arrastra una foto o pega una captura
                    </p>
                    <p className="text-xs text-[#6B645C]">
                      JPG, PNG o WEBP · Optimizada automáticamente
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#1B4D3E]" />
                      <span>Elegir archivo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#1B4D3E]" />
                      <span>Tomar foto</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Metadata Fields */}
            <div className="lg:col-span-7 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#6B645C]">
                    Título o concepto
                  </span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={SCHEMA_LIMITS.CAPTURE_TITLE_MAX}
                    placeholder="Ej. Comprobante arriendo, Factura luz..."
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5DFD5] rounded-lg text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#6B645C]">
                    Fecha
                  </span>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5DFD5] rounded-lg text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#6B645C]">
                    Monto de referencia (COP, opcional)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amountDisplay}
                    onChange={(e) =>
                      setAmountDisplay(formatCOPDigits(e.target.value))
                    }
                    placeholder="$ 0"
                    className="w-full px-3 py-2 text-sm num-tabular bg-white border border-[#E5DFD5] rounded-lg text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#6B645C]">
                    Cuenta relacionada (opcional)
                  </span>
                  <select
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5DFD5] rounded-lg text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                  >
                    <option value="">Sin cuenta específica</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.name}>
                        {acc.name} ({acc.institution})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#6B645C]">
                  Nota o detalle (opcional)
                </span>
                <textarea
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  maxLength={SCHEMA_LIMITS.CAPTURE_SUMMARY_MAX}
                  placeholder="Ej. Garantía de 1 año, soporte para reembolso..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E5DFD5] rounded-lg text-[#1C1917] focus:outline-none focus:border-[#1B4D3E] resize-none"
                />
              </label>

              {uploadError && (
                <p className="text-xs font-medium text-[#B91C1C]">
                  {uploadError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    resetUploadForm();
                    setUploadPanelOpen(false);
                  }}
                  className="px-3.5 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Guardar en galería</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Compact Summary Strip */}
      <div className="surface-card p-4 grid grid-cols-3 divide-x divide-[#EAE4DA]">
        <div className="pr-3 sm:px-3">
          <p className="text-[11px] uppercase tracking-wider font-medium text-[#8C847A]">
            Total archivadas
          </p>
          <p className="num-tabular text-lg sm:text-xl font-semibold text-[#1C1917] mt-0.5">
            {captures.length}
          </p>
        </div>
        <div className="px-3">
          <p className="text-[11px] uppercase tracking-wider font-medium text-[#8C847A]">
            En este equipo
          </p>
          <p className="num-tabular text-lg sm:text-xl font-semibold text-[#1B4D3E] mt-0.5">
            {storageStats.localCount}
            <span className="text-xs font-normal text-[#8C847A]">
              {' '}
              / {captures.length}
            </span>
          </p>
        </div>
        <div className="pl-3 sm:px-3">
          <p className="text-[11px] uppercase tracking-wider font-medium text-[#8C847A]">
            Espacio local
          </p>
          <p className="num-tabular text-lg sm:text-xl font-semibold text-[#1C1917] mt-0.5">
            {formatFileSize(storageStats.totalBytes)}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtrar capturas por tipo"
          className="flex flex-wrap items-center gap-1.5"
        >
          {filterTabs.map((tab) => {
            const active = kindFilter === tab.id;
            const count = kindCounts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setKindFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1B4D3E] border-[#1B4D3E] text-white'
                    : 'bg-white border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`num-tabular text-[11px] ${
                    active ? 'text-white/80' : 'text-[#8C847A]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-[#8C847A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por comercio, cuenta o nota..."
            className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-[#E5DFD5] rounded-lg text-[#1C1917] placeholder:text-[#8C847A] focus:outline-none focus:border-[#1B4D3E]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Gallery Content */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="surface-card overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-[#EAE4DA]" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 bg-[#EAE4DA] rounded w-3/4" />
                <div className="h-3 bg-[#F3EFE8] rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : captures.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F3EFE8] border border-[#E5DFD5] text-[#1B4D3E] flex items-center justify-center mx-auto">
            <Images className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
              Tu galería de recibos está lista
            </h2>
            <p className="text-sm text-[#6B645C]">
              Cada vez que escanees una captura bancaria, una factura o una
              actualización de saldo, quedará guardada aquí automáticamente para
              que puedas consultarla cuando quieras.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenScanCapture}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
              <span>Escanear comprobante</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadPanelOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1C1917] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#1B4D3E]" />
              <span>Guardar foto manualmente</span>
            </button>
          </div>
        </div>
      ) : filteredCaptures.length === 0 ? (
        <div className="surface-card p-8 text-center space-y-3">
          <p className="text-sm font-medium text-[#1C1917]">
            No encontramos capturas que coincidan con ese filtro.
          </p>
          <button
            type="button"
            onClick={() => {
              setKindFilter('all');
              setSearchQuery('');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1B4D3E] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg cursor-pointer"
          >
            <span>Mostrar todas las capturas</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCaptures.map((capture) => {
            const media = mediaMap[capture.id];
            const kindInfo = KIND_META[capture.kind];
            const subtitle = [capture.entity, capture.accountName]
              .filter(Boolean)
              .join(' · ');
            const isAttaching = attachingId === capture.id;

            return (
              <article
                key={capture.id}
                className="surface-card overflow-hidden flex flex-col group"
              >
                {/* Preview Area */}
                <div className="relative aspect-[4/3] bg-[#F3EFE8] border-b border-[#E5DFD5] overflow-hidden">
                  {media?.dataUrl ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxId(capture.id);
                        setZoomed(false);
                      }}
                      aria-label={`Ampliar captura: ${capture.title}`}
                      className="w-full h-full block relative cursor-pointer text-left"
                    >
                      <img
                        src={media.dataUrl}
                        alt={capture.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-[#1C1917]/0 group-hover:bg-[#1C1917]/25 transition-colors flex items-center justify-center">
                        <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C1917]/85 text-white text-xs font-medium">
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Ampliar</span>
                        </span>
                      </div>
                    </button>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-center p-5 gap-2.5">
                      <ImageOff
                        className="w-6 h-6 text-[#8C847A]"
                        aria-hidden="true"
                      />
                      <div className="space-y-0.5">
                        <p className="text-xs font-medium text-[#1C1917]">
                          Imagen guardada en otro dispositivo
                        </p>
                        <p className="text-[11px] text-[#8C847A]">
                          Los datos sí están sincronizados en tu cuenta.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isAttaching}
                        onClick={() => handleTriggerAttachLocal(capture)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-white border border-[#E5DFD5] hover:bg-[#FAF8F5] rounded-lg cursor-pointer"
                      >
                        {isAttaching ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>Adjuntar foto aquí</span>
                      </button>
                    </div>
                  )}

                  {/* Corner Badges */}
                  <span
                    className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[11px] font-medium backdrop-blur-xs pointer-events-none ${kindInfo.badgeClass}`}
                  >
                    {kindInfo.label}
                  </span>
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/92 text-[#1C1917] border border-[#E5DFD5]/80 pointer-events-none">
                    {formatShortDate(capture.date)}
                  </span>
                </div>

                {/* Metadata & Quick Actions */}
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#1C1917] line-clamp-1">
                      {capture.title}
                    </h3>
                    {capture.amountCOP > 0 && (
                      <span className="num-tabular text-xs font-semibold text-[#1B4D3E] whitespace-nowrap shrink-0">
                        {formatCOP(capture.amountCOP)}
                      </span>
                    )}
                  </div>

                  {subtitle && (
                    <p className="text-xs text-[#6B645C] truncate">
                      {subtitle}
                    </p>
                  )}

                  {capture.summary && (
                    <p className="text-xs text-[#6B645C] line-clamp-2 leading-relaxed">
                      {capture.summary}
                    </p>
                  )}

                  <div className="pt-2.5 mt-auto border-t border-[#EAE4DA] flex items-center justify-between gap-2">
                    {media?.dataUrl ? (
                      <button
                        type="button"
                        onClick={() => {
                          setLightboxId(capture.id);
                          setZoomed(false);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Ver completa</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleTriggerAttachLocal(capture)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Adjuntar imagen</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      {media?.dataUrl && (
                        <button
                          type="button"
                          onClick={() => handleDownloadMedia(capture, media)}
                          aria-label={`Descargar ${capture.title}`}
                          title="Descargar imagen JPG"
                          className="p-1.5 rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRequestDeleteCapture(capture)}
                        aria-label={`Eliminar ${capture.title}`}
                        title="Eliminar captura"
                        className="p-1.5 rounded-lg text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full-Screen Lightbox Viewer */}
      {activeLightboxCapture && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Visor de captura: ${activeLightboxCapture.title}`}
          className="fixed inset-0 z-50 bg-[#1C1917]/92 backdrop-blur-xs flex flex-col"
        >
          {/* Top Toolbar */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0 flex items-center gap-2.5">
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${KIND_META[activeLightboxCapture.kind].badgeClass}`}
              >
                {KIND_META[activeLightboxCapture.kind].label}
              </span>
              <h2 className="text-sm sm:text-base font-medium text-white truncate">
                {activeLightboxCapture.title}
              </h2>
              <span className="hidden sm:inline text-xs text-white/55 num-tabular shrink-0">
                {lightboxIndex + 1} / {filteredCaptures.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeLightboxMedia?.dataUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoomed((prev) => !prev)}
                    aria-label={zoomed ? 'Ajustar a pantalla' : 'Acercar imagen'}
                    title={zoomed ? 'Ajustar a pantalla' : 'Acercar'}
                    className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    {zoomed ? (
                      <>
                        <ZoomOut className="w-4 h-4" />
                        <span className="hidden sm:inline">Ajustar</span>
                      </>
                    ) : (
                      <>
                        <ZoomIn className="w-4 h-4" />
                        <span className="hidden sm:inline">Zoom</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadMedia(
                        activeLightboxCapture,
                        activeLightboxMedia,
                      )
                    }
                    aria-label="Descargar imagen"
                    title="Descargar JPG"
                    className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span className="hidden sm:inline">Descargar</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => onRequestDeleteCapture(activeLightboxCapture)}
                aria-label="Eliminar captura"
                title="Eliminar"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-[#B91C1C] text-white transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setLightboxId(null);
                  setZoomed(false);
                }}
                aria-label="Cerrar visor"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Main Image Canvas */}
          <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8 overflow-auto">
            {filteredCaptures.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const prevIdx =
                    (lightboxIndex - 1 + filteredCaptures.length) %
                    filteredCaptures.length;
                  setLightboxId(filteredCaptures[prevIdx].id);
                  setZoomed(false);
                }}
                aria-label="Captura anterior"
                className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 h-10 w-10 rounded-full bg-black/55 hover:bg-black/80 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {activeLightboxMedia?.dataUrl ? (
              <img
                src={activeLightboxMedia.dataUrl}
                alt={activeLightboxCapture.title}
                onClick={() => setZoomed((prev) => !prev)}
                className={`rounded-lg shadow-2xl transition-all select-none ${
                  zoomed
                    ? 'max-w-none w-auto cursor-zoom-out'
                    : 'max-h-full max-w-full object-contain cursor-zoom-in'
                }`}
              />
            ) : (
              <div className="text-center space-y-3 max-w-sm">
                <ImageOff className="w-10 h-10 text-white/50 mx-auto" />
                <p className="text-sm text-white/85 font-medium">
                  Esta imagen se subió desde otro dispositivo.
                </p>
                <button
                  type="button"
                  onClick={() => handleTriggerAttachLocal(activeLightboxCapture)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#FAF8F5] rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Adjuntar foto en este equipo</span>
                </button>
              </div>
            )}

            {filteredCaptures.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const nextIdx = (lightboxIndex + 1) % filteredCaptures.length;
                  setLightboxId(filteredCaptures[nextIdx].id);
                  setZoomed(false);
                }}
                aria-label="Captura siguiente"
                className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 h-10 w-10 rounded-full bg-black/55 hover:bg-black/80 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Bottom Metadata Bar */}
          <div className="px-4 sm:px-6 py-3.5 border-t border-white/10 bg-black/30 shrink-0">
            <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-white/80">
              <div className="space-y-0.5 min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-medium text-white">
                    {formatShortDate(activeLightboxCapture.date)}
                  </span>
                  {activeLightboxCapture.entity && (
                    <span>· {activeLightboxCapture.entity}</span>
                  )}
                  {activeLightboxCapture.accountName && (
                    <span>· {activeLightboxCapture.accountName}</span>
                  )}
                  {activeLightboxCapture.amountCOP > 0 && (
                    <span className="num-tabular font-semibold text-[#86EFAC]">
                      · {formatCOP(activeLightboxCapture.amountCOP)}
                    </span>
                  )}
                </p>
                {activeLightboxCapture.summary && (
                  <p className="text-white/65 truncate">
                    {activeLightboxCapture.summary}
                  </p>
                )}
              </div>

              {activeLightboxMedia && (
                <p className="num-tabular text-[11px] text-white/55 shrink-0">
                  {activeLightboxMedia.width > 0 &&
                  activeLightboxMedia.height > 0
                    ? `${activeLightboxMedia.width} × ${activeLightboxMedia.height} px · `
                    : ''}
                  {formatFileSize(activeLightboxMedia.sizeBytes)}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
