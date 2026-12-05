import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface MobileInstallModalProps {
  open: boolean;
  onClose: () => void;
}

type GuidePlatform = 'android' | 'ios';

function buildQrSvgData(text: string): { size: number; path: string } | null {
  if (!text) return null;
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    let d = '';
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (qr.modules.get(row, col)) {
          d += `M${col},${row}h1v1h-1z`;
        }
      }
    }
    return { size, path: d };
  } catch {
    return null;
  }
}

export function MobileInstallModal({ open, onClose }: MobileInstallModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [platformTab, setPlatformTab] = useState<GuidePlatform>(() =>
    isIOS ? 'ios' : 'android',
  );
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);

  const activeUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  const isAiStudioPreviewUrl =
    activeUrl.startsWith('https://ais-dev-') ||
    activeUrl.startsWith('https://ais-pre-') ||
    activeUrl.includes('aistudio.google.com');

  const qrSvg = useMemo(() => buildQrSvgData(activeUrl), [activeUrl]);

  useEffect(() => {
    if (open) {
      setPlatformTab(isIOS ? 'ios' : 'android');
    }
  }, [open, isIOS]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyLink = async () => {
    if (!activeUrl) return;
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const input = document.createElement('input');
      input.value = activeUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleDirectInstall = async () => {
    setInstalling(true);
    try {
      const accepted = await install();
      if (accepted) {
        onClose();
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-install-modal-title"
    >
      <div
        className="fixed inset-0 bg-[#1C1917]/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#FAF8F5] border-t sm:border border-[#E5DFD5] rounded-t-2xl sm:rounded-xl shadow-xl pb-safe">
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-[#D6CEC2]" />
        </div>

        {/* Header */}
        <div className="px-6 py-4 sm:py-5 border-b border-[#E5DFD5] flex items-start justify-between gap-4 bg-white sm:rounded-t-xl">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#1B4D3E] text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="mobile-install-modal-title"
                className="font-editorial text-lg font-medium text-[#1C1917] leading-snug"
              >
                Usar Kaudal en el celular
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Instálala como app en Android o iPhone con tus datos sincronizados.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Installed confirmation or 1-tap install CTA */}
          {isInstalled ? (
            <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-white border border-[#1B4D3E]/25 text-sm text-[#1B4D3E]">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Kaudal ya está instalada en modo app en este dispositivo.</span>
            </div>
          ) : isInstallable ? (
            <div className="bg-white border border-[#1B4D3E]/25 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#1C1917]">
                  Instalación directa disponible
                </p>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Agrega el ícono de Kaudal a tu pantalla de inicio en un toque.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void handleDirectInstall();
                }}
                disabled={installing}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{installing ? 'Instalando...' : 'Instalar Kaudal'}</span>
              </button>
            </div>
          ) : null}

          {/* QR Code + Direct Link Card */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="w-[156px] h-[156px] rounded-xl border border-[#E5DFD5] bg-white p-2.5 flex items-center justify-center shrink-0">
                {qrSvg ? (
                  <svg
                    viewBox={`-2 -2 ${qrSvg.size + 4} ${qrSvg.size + 4}`}
                    className="w-full h-full"
                    role="img"
                    aria-label="Código QR para abrir Kaudal en el celular"
                    shapeRendering="crispEdges"
                  >
                    <rect
                      x={-2}
                      y={-2}
                      width={qrSvg.size + 4}
                      height={qrSvg.size + 4}
                      fill="#FFFFFF"
                    />
                    <path d={qrSvg.path} fill="#1C1917" />
                  </svg>
                ) : (
                  <span className="text-xs text-[#8C847A] text-center px-2">
                    Copia el enlace para abrir en tu celular
                  </span>
                )}
              </div>

              <div className="flex-1 min-w-0 text-center sm:text-left">
                <p className="text-sm font-semibold text-[#1C1917]">
                  Escanea desde la cámara de tu celular
                </p>
                <p className="text-xs text-[#6B645C] leading-relaxed mt-1 mb-3">
                  Abre este enlace en Safari (iPhone) o Chrome (Android) e inicia sesión con tu misma cuenta de Google para ver tus saldos y movimientos al instante.
                </p>

                {isAiStudioPreviewUrl && (
                  <p className="text-[11px] text-[#8C847A] leading-relaxed mb-3 bg-[#F7F4EE] border border-[#E5DFD5] rounded-lg px-3 py-2">
                    Estás en un enlace de vista previa de Google AI Studio. Si la agregas al iPhone desde aquí, aparecerá como acceso directo de Google AI y pedirá permisos e inicio de sesión en cada entrada. Para instalarla como app independiente con el ícono de <strong className="text-[#1C1917] font-medium">Kaudal</strong>, usa <strong className="text-[#1C1917] font-medium">Deploy app (Cloud Run)</strong> arriba —no «Share»— y abre esa URL pública en Safari.
                  </p>
                )}

                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#F7F4EE] border border-[#E5DFD5] text-xs num-tabular text-[#6B645C] truncate">
                    {activeUrl}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyLink();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
                        <span className="text-[#1B4D3E]">Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Step-by-step installation guide */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <p className="text-sm font-semibold text-[#1C1917]">
                Cómo instalarla paso a paso
              </p>

              <div
                className="inline-flex rounded-lg bg-[#F3EFE8] p-1 border border-[#E5DFD5]"
                role="tablist"
                aria-label="Seleccionar sistema operativo"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={platformTab === 'android'}
                  onClick={() => setPlatformTab('android')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    platformTab === 'android'
                      ? 'bg-white text-[#1C1917] shadow-2xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  Android
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={platformTab === 'ios'}
                  onClick={() => setPlatformTab('ios')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    platformTab === 'ios'
                      ? 'bg-white text-[#1C1917] shadow-2xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  iPhone
                </button>
              </div>
            </div>

            {platformTab === 'android' ? (
              <ol className="space-y-3 text-sm text-[#1C1917]">
                <li className="flex items-start gap-3">
                  <span className="num-tabular text-xs font-semibold text-[#1B4D3E] bg-[#F3EFE8] border border-[#E5DFD5] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span className="text-xs sm:text-sm text-[#6B645C] leading-relaxed">
                    Abre Kaudal en <strong className="text-[#1C1917] font-medium">Google Chrome</strong> en tu celular.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="num-tabular text-xs font-semibold text-[#1B4D3E] bg-[#F3EFE8] border border-[#E5DFD5] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span className="text-xs sm:text-sm text-[#6B645C] leading-relaxed">
                    Toca el botón <strong className="text-[#1C1917] font-medium">Instalar</strong> arriba o el menú{' '}
                    <MoreVertical className="inline w-3.5 h-3.5 text-[#1C1917] -mt-0.5" aria-hidden="true" />{' '}
                    de Chrome en la esquina superior derecha.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="num-tabular text-xs font-semibold text-[#1B4D3E] bg-[#F3EFE8] border border-[#E5DFD5] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span className="text-xs sm:text-sm text-[#6B645C] leading-relaxed">
                    Selecciona <strong className="text-[#1C1917] font-medium">Instalar aplicación</strong> o{' '}
                    <strong className="text-[#1C1917] font-medium">Agregar a la pantalla principal</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-[#1C1917]">
                <li className="flex items-start gap-3">
                  <span className="num-tabular text-xs font-semibold text-[#1B4D3E] bg-[#F3EFE8] border border-[#E5DFD5] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span className="text-xs sm:text-sm text-[#6B645C] leading-relaxed">
                    Abre el enlace en <strong className="text-[#1C1917] font-medium">Safari</strong> (en iPhone la instalación de apps web funciona desde Safari).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="num-tabular text-xs font-semibold text-[#1B4D3E] bg-[#F3EFE8] border border-[#E5DFD5] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span className="text-xs sm:text-sm text-[#6B645C] leading-relaxed">
                    Toca el botón <strong className="text-[#1C1917] font-medium">Compartir</strong>{' '}
                    <Share className="inline w-3.5 h-3.5 text-[#1C1917] -mt-0.5" aria-hidden="true" />{' '}
                    en la barra inferior de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="num-tabular text-xs font-semibold text-[#1B4D3E] bg-[#F3EFE8] border border-[#E5DFD5] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span className="text-xs sm:text-sm text-[#6B645C] leading-relaxed">
                    Desliza y elige{' '}
                    <strong className="text-[#1C1917] font-medium">Agregar a inicio</strong>{' '}
                    <PlusSquare className="inline w-3.5 h-3.5 text-[#1C1917] -mt-0.5" aria-hidden="true" />, luego confirma en{' '}
                    <strong className="text-[#1C1917] font-medium">Agregar</strong>.
                  </span>
                </li>
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
