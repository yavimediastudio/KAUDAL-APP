import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  LayoutDashboard,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type CSSProperties,
} from 'react';
import { BrandMark } from './BrandMark';

interface GuidedTourOverlayProps {
  open: boolean;
  userName?: string;
  onClose: () => void;
  onComplete: () => void;
}

interface TourStepConfig {
  id: 'welcome' | 'summary' | 'accounts' | 'transactions' | 'analyst';
  kicker: string;
  title: string;
  description: string;
  tip?: string;
  mobileMoreHint?: string;
  targetSelectors: string[];
  icon?: typeof LayoutDashboard;
}

const TOUR_STEPS: TourStepConfig[] = [
  {
    id: 'welcome',
    kicker: 'Guía rápida',
    title: 'Bienvenido a Kaudal',
    description:
      'En menos de un minuto conocerás los cuatro pilares esenciales para organizar tus finanzas personales en pesos colombianos y dólares.',
    targetSelectors: [],
  },
  {
    id: 'summary',
    kicker: 'Resumen',
    title: 'Tu pulso financiero en un vistazo',
    description:
      'Aquí verás tu balance mensual, el progreso de tus gastos frente a ingresos, alertas próximas y el estado general de tu salud financiera.',
    tip: 'Puedes cambiar entre vista mensual, quincenal o anual desde el selector de periodo.',
    targetSelectors: [
      '[data-tour-target="nav-summary"]',
      '[data-tour-target="mobile-nav-summary"]',
    ],
    icon: LayoutDashboard,
  },
  {
    id: 'accounts',
    kicker: 'Cuentas',
    title: 'Todo tu patrimonio en un solo lugar',
    description:
      'Agrega tus cuentas de ahorro, Cajitas remuneradas, ETFs, criptomonedas de Binance con precio en vivo, tarjetas de crédito o préstamos.',
    tip: 'Kaudal clasifica automáticamente tus activos en Ahorro, Liquidez, Inversión y Cripto.',
    targetSelectors: [
      '[data-tour-target="nav-accounts"]',
      '[data-tour-target="mobile-nav-accounts"]',
    ],
    icon: Wallet,
  },
  {
    id: 'transactions',
    kicker: 'Movimientos',
    title: 'Registra ingresos y gastos en segundos',
    description:
      'Usa este acceso rápido para anotar cualquier movimiento manual, subir una captura de pantalla bancaria o dictarlo por voz sin llenar formularios.',
    tip: 'Cada registro actualiza automáticamente el saldo de la cuenta que elijas.',
    targetSelectors: [
      '[data-tour-target="quick-add-tx"]',
      '[data-tour-target="mobile-quick-add-tx"]',
    ],
    icon: ArrowLeftRight,
  },
  {
    id: 'analyst',
    kicker: 'Analista IA',
    title: 'Consulta y opera con tu Analista IA',
    description:
      'Pregúntale en lenguaje natural cómo vas este mes, cuánto gastaste por categoría o pídele ayuda para registrar movimientos, cuentas y presupuestos.',
    tip: 'Siempre trabaja con tus cifras reales y te pide confirmación antes de crear o modificar datos.',
    mobileMoreHint: 'En celular encontrarás el Analista IA dentro del menú Más.',
    targetSelectors: [
      '[data-tour-target="nav-analyst"]',
      '[data-tour-target="mobile-nav-more"]',
    ],
    icon: Sparkles,
  },
];

interface TargetRectState {
  top: number;
  left: number;
  width: number;
  height: number;
  matchedSelector: string;
}

function findVisibleTarget(selectors: string[]): TargetRectState | null {
  if (typeof window === 'undefined' || selectors.length === 0) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  for (const selector of selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (
      rect.bottom < 0 ||
      rect.top > vh ||
      rect.right < 0 ||
      rect.left > vw
    ) {
      continue;
    }
    return {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      matchedSelector: selector,
    };
  }
  return null;
}

export function GuidedTourOverlay({
  open,
  userName,
  onClose,
  onComplete,
}: GuidedTourOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const maskId = useId();
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRectState | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  const currentStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === TOUR_STEPS.length - 1;

  const measureTarget = useCallback(() => {
    if (!open) return;
    setViewport({
      width: window.innerWidth,
      height: window.innerHeight,
    });
    setTargetRect(findVisibleTarget(currentStep.targetSelectors));
  }, [open, currentStep.targetSelectors]);

  useLayoutEffect(() => {
    if (!open) return;
    measureTarget();
    const rafId = window.requestAnimationFrame(measureTarget);
    window.addEventListener('resize', measureTarget, { passive: true });
    window.addEventListener('scroll', measureTarget, {
      passive: true,
      capture: true,
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, { capture: true });
    };
  }, [open, measureTarget]);

  const handleNext = useCallback(() => {
    if (isLastStep) {
      onComplete();
      return;
    }
    setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1));
  }, [isLastStep, onComplete]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNext();
      } else if (event.key === 'ArrowLeft' && !isFirstStep) {
        event.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, handleNext, handlePrev, isFirstStep]);

  const firstName = userName?.trim().split(/\s+/)[0] || '';
  const pad = 8;
  const cutout = targetRect
    ? {
        x: Math.max(4, targetRect.left - pad),
        y: Math.max(4, targetRect.top - pad),
        width: targetRect.width + pad * 2,
        height: targetRect.height + pad * 2,
      }
    : null;

  // Smart responsive tooltip card coordinates
  const cardWidth = Math.min(400, viewport.width - 32);
  const estimatedCardHeight = 290;
  let cardPositionStyle: CSSProperties | null = null;

  if (cutout) {
    const isDesktopSidebar = viewport.width >= 1024 && cutout.x < 260;
    const isTopHeader = cutout.y < 110;
    const isBottomBar = cutout.y > viewport.height - 140;

    if (isDesktopSidebar) {
      const left = Math.min(
        cutout.x + cutout.width + 18,
        viewport.width - cardWidth - 20,
      );
      const top = Math.min(
        Math.max(20, cutout.y - 16),
        Math.max(20, viewport.height - estimatedCardHeight - 20),
      );
      cardPositionStyle = { top, left, width: cardWidth };
    } else if (isTopHeader) {
      const top = Math.min(
        cutout.y + cutout.height + 16,
        Math.max(20, viewport.height - estimatedCardHeight - 20),
      );
      const preferredLeft = cutout.x + cutout.width - cardWidth;
      const left = Math.min(
        Math.max(16, preferredLeft),
        viewport.width - cardWidth - 16,
      );
      cardPositionStyle = { top, left, width: cardWidth };
    } else if (isBottomBar) {
      const bottom = Math.min(
        viewport.height - cutout.y + 16,
        viewport.height - 120,
      );
      const left = Math.max(16, Math.round((viewport.width - cardWidth) / 2));
      cardPositionStyle = { bottom, left, width: cardWidth };
    } else {
      const spaceBelow = viewport.height - (cutout.y + cutout.height);
      const top =
        spaceBelow > estimatedCardHeight + 24
          ? cutout.y + cutout.height + 16
          : Math.max(16, cutout.y - estimatedCardHeight - 16);
      const left = Math.min(
        Math.max(16, cutout.x),
        viewport.width - cardWidth - 16,
      );
      cardPositionStyle = { top, left, width: cardWidth };
    }
  }

  const isMobileMoreAnchor =
    targetRect?.matchedSelector === '[data-tour-target="mobile-nav-more"]';
  const StepIcon = currentStep.icon;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kaudal-tour-title"
        >
          {/* Fullscreen dim backdrop with SVG spotlight cutout */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0"
            onClick={onClose}
            aria-hidden="true"
          >
            {cutout ? (
              <svg
                className="w-full h-full block"
                width={viewport.width}
                height={viewport.height}
              >
                <defs>
                  <mask id={maskId}>
                    <rect
                      x="0"
                      y="0"
                      width={viewport.width}
                      height={viewport.height}
                      fill="white"
                    />
                    <rect
                      x={cutout.x}
                      y={cutout.y}
                      width={cutout.width}
                      height={cutout.height}
                      rx={12}
                      ry={12}
                      fill="black"
                    />
                  </mask>
                </defs>
                <rect
                  x="0"
                  y="0"
                  width={viewport.width}
                  height={viewport.height}
                  fill="rgba(28, 25, 23, 0.56)"
                  mask={`url(#${maskId})`}
                />
              </svg>
            ) : (
              <div className="w-full h-full bg-[#1C1917]/55 backdrop-blur-[1.5px]" />
            )}
          </motion.div>

          {/* Crisp highlight frame around active target */}
          {cutout && (
            <div
              aria-hidden="true"
              className="fixed pointer-events-none rounded-xl border-2 border-[#1B4D3E] transition-all duration-200"
              style={{
                top: cutout.y,
                left: cutout.x,
                width: cutout.width,
                height: cutout.height,
                boxShadow: '0 0 0 4px rgba(255, 255, 255, 0.22)',
              }}
            />
          )}

          {/* Positioned or Centered Dialog Card */}
          <div
            className={
              cardPositionStyle
                ? 'fixed z-10'
                : 'fixed inset-0 z-10 flex items-center justify-center p-4 pointer-events-none'
            }
            style={cardPositionStyle ?? undefined}
          >
            <motion.div
              key={currentStep.id}
              initial={
                prefersReducedMotion
                  ? false
                  : { opacity: 0, y: 8, scale: 0.99 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                prefersReducedMotion
                  ? undefined
                  : { opacity: 0, y: -4, scale: 0.99 }
              }
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className={`pointer-events-auto surface-card rounded-2xl overflow-hidden ${
                cardPositionStyle ? 'w-full' : 'w-full max-w-[440px]'
              }`}
            >
              {/* Top Bar: Step counter + Close */}
              <div className="px-5 pt-4 pb-3 border-b border-[#EFEAE1] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#6B645C] min-w-0">
                  <span className="num-tabular font-medium text-[#1B4D3E]">
                    Paso {stepIndex + 1} de {TOUR_STEPS.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{currentStep.kicker}</span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Cerrar tutorial guiado"
                  className="h-8 w-8 -mr-1 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 space-y-4">
                {isFirstStep ? (
                  <div className="flex items-center gap-3">
                    <BrandMark size="md" />
                    <div>
                      <h2
                        id="kaudal-tour-title"
                        className="font-editorial text-xl font-medium text-[#1C1917] leading-tight"
                      >
                        {firstName
                          ? `Hola ${firstName}, bienvenido a Kaudal`
                          : currentStep.title}
                      </h2>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    {StepIcon && (
                      <div className="w-9 h-9 rounded-lg bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0 mt-0.5">
                        <StepIcon className="w-4 h-4" aria-hidden="true" />
                      </div>
                    )}
                    <h2
                      id="kaudal-tour-title"
                      className="font-editorial text-xl font-medium text-[#1C1917] leading-snug"
                    >
                      {currentStep.title}
                    </h2>
                  </div>
                )}

                <p className="text-sm text-[#4A453F] leading-relaxed">
                  {currentStep.description}
                </p>

                {isFirstStep && (
                  <ol className="pt-1 space-y-2 border-t border-[#EFEAE1] text-xs text-[#6B645C]">
                    <li className="flex items-baseline gap-2.5 pt-2">
                      <span className="num-tabular font-medium text-[#1B4D3E]">
                        01.
                      </span>
                      <span>
                        <strong className="font-medium text-[#1C1917]">
                          Resumen
                        </strong>{' '}
                        — balance mensual, alertas y salud financiera
                      </span>
                    </li>
                    <li className="flex items-baseline gap-2.5">
                      <span className="num-tabular font-medium text-[#1B4D3E]">
                        02.
                      </span>
                      <span>
                        <strong className="font-medium text-[#1C1917]">
                          Cuentas
                        </strong>{' '}
                        — ahorro, liquidez, ETFs, cripto y tarjetas
                      </span>
                    </li>
                    <li className="flex items-baseline gap-2.5">
                      <span className="num-tabular font-medium text-[#1B4D3E]">
                        03.
                      </span>
                      <span>
                        <strong className="font-medium text-[#1C1917]">
                          Movimientos
                        </strong>{' '}
                        — manual, captura de pantalla o dictado por voz
                      </span>
                    </li>
                    <li className="flex items-baseline gap-2.5">
                      <span className="num-tabular font-medium text-[#1B4D3E]">
                        04.
                      </span>
                      <span>
                        <strong className="font-medium text-[#1C1917]">
                          Analista IA
                        </strong>{' '}
                        — preguntas y registros asistidos sobre tus datos
                      </span>
                    </li>
                  </ol>
                )}

                {!isFirstStep && (currentStep.tip || isMobileMoreAnchor) && (
                  <p className="text-xs text-[#6B645C] bg-[#FAF8F5] border border-[#EFEAE1] rounded-lg px-3.5 py-2.5 leading-relaxed">
                    {isMobileMoreAnchor && currentStep.mobileMoreHint
                      ? `${currentStep.mobileMoreHint} ${currentStep.tip ?? ''}`
                      : currentStep.tip}
                  </p>
                )}

                {/* Progress Segments */}
                <div
                  className="grid grid-cols-5 gap-1.5 pt-1"
                  aria-hidden="true"
                >
                  {TOUR_STEPS.map((step, idx) => (
                    <div
                      key={step.id}
                      className={`h-1 rounded-full transition-colors ${
                        idx <= stepIndex ? 'bg-[#1B4D3E]' : 'bg-[#E5DFD5]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Footer Actions */}
              <div className="px-5 py-3.5 bg-[#FAF8F5] border-t border-[#EFEAE1] flex items-center justify-between gap-2">
                {isFirstStep ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Omitir por ahora
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePrev}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#EFEAE1]/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Anterior</span>
                  </button>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  {!isFirstStep && !isLastStep && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-2.5 py-2 text-xs font-medium text-[#8C847A] hover:text-[#1C1917] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Omitir
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>
                      {isFirstStep
                        ? 'Comenzar recorrido'
                        : isLastStep
                          ? 'Empezar a usar Kaudal'
                          : 'Siguiente'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
