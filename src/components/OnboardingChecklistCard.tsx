import { ArrowRight, Check, Compass, X } from 'lucide-react';

interface OnboardingChecklistCardProps {
  accountsCount: number;
  transactionsCount: number;
  visitedAccounts: boolean;
  visitedAnalyst: boolean;
  onAddAccount: () => void;
  onAddTransaction: () => void;
  onOpenAccounts: () => void;
  onOpenAnalyst: () => void;
  onReplayTour: () => void;
  onDismiss: () => void;
}

interface ChecklistStepItem {
  id: string;
  stepNumber: string;
  title: string;
  description: string;
  completed: boolean;
  actionLabel: string;
  onAction: () => void;
}

export function OnboardingChecklistCard({
  accountsCount,
  transactionsCount,
  visitedAccounts,
  visitedAnalyst,
  onAddAccount,
  onAddTransaction,
  onOpenAccounts,
  onOpenAnalyst,
  onReplayTour,
  onDismiss,
}: OnboardingChecklistCardProps) {
  const steps: ChecklistStepItem[] = [
    {
      id: 'first-account',
      stepNumber: '01',
      title: 'Agrega tu primera cuenta o producto',
      description:
        'Cuenta de ahorros, Cajita remunerada, ETF, Binance o tarjeta de crédito.',
      completed: accountsCount > 0,
      actionLabel: 'Agregar cuenta',
      onAction: onAddAccount,
    },
    {
      id: 'first-transaction',
      stepNumber: '02',
      title: 'Registra tu primer movimiento',
      description:
        'Anota un ingreso o gasto manual, subiendo captura o dictando por voz.',
      completed: transactionsCount > 0,
      actionLabel: 'Registrar',
      onAction: onAddTransaction,
    },
    {
      id: 'explore-accounts',
      stepNumber: '03',
      title: 'Explora tu consolidado en Cuentas',
      description:
        'Visualiza tu patrimonio dividido en Ahorro, Liquidez, Inversión y Cripto.',
      completed: visitedAccounts || accountsCount > 0,
      actionLabel: 'Ir a Cuentas',
      onAction: onOpenAccounts,
    },
    {
      id: 'try-analyst',
      stepNumber: '04',
      title: 'Haz una consulta al Analista IA',
      description:
        'Pregunta por tu balance del mes o pide ayuda para registrar movimientos.',
      completed: visitedAnalyst,
      actionLabel: 'Abrir Analista',
      onAction: onOpenAnalyst,
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const totalCount = steps.length;
  const allCompleted = completedCount === totalCount;
  const progressPct = Math.round((completedCount / totalCount) * 100);

  return (
    <section
      aria-label="Primeros pasos en Kaudal"
      className="surface-card rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 sm:px-6 py-4 border-b border-[#EFEAE1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
              Primeros pasos en Kaudal
            </h2>
            <span className="num-tabular text-xs font-medium text-[#1B4D3E]">
              {completedCount} de {totalCount} completados
            </span>
          </div>
          <p className="text-xs text-[#6B645C] mt-0.5">
            {allCompleted
              ? 'Ya configuraste los pilares esenciales de tu libro financiero.'
              : 'Completa estos pasos para sacarle el mayor provecho desde el primer día.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={onReplayTour}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Ver tour guiado</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Ocultar lista de primeros pasos"
            title="Ocultar (puedes reactivarla en Perfil)"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#8C847A] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Subtle Progress Bar */}
      <div className="h-1 w-full bg-[#EFEAE1]">
        <div
          className="h-full bg-[#1B4D3E] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Checklist Rows */}
      <div className="divide-y divide-[#EFEAE1]">
        {steps.map((step) => (
          <div
            key={step.id}
            className="px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              {step.completed ? (
                <div
                  className="w-6 h-6 rounded-full bg-[#1B4D3E] text-white flex items-center justify-center shrink-0 mt-0.5"
                  aria-label="Completado"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              ) : (
                <div className="w-6 h-6 rounded-full border border-[#D5CCBF] bg-[#FAF8F5] text-[#6B645C] text-[11px] font-medium num-tabular flex items-center justify-center shrink-0 mt-0.5">
                  {step.stepNumber}
                </div>
              )}

              <div className="min-w-0">
                <p
                  className={`text-sm font-medium leading-snug ${
                    step.completed
                      ? 'text-[#6B645C] line-through decoration-[#C7BEB2]'
                      : 'text-[#1C1917]'
                  }`}
                >
                  {step.title}
                </p>
                <p className="text-xs text-[#6B645C] mt-0.5 leading-relaxed">
                  {step.description}
                </p>
              </div>
            </div>

            {step.completed ? (
              <span className="text-xs font-medium text-[#166534] whitespace-nowrap shrink-0">
                Listo
              </span>
            ) : (
              <button
                type="button"
                onClick={step.onAction}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{step.actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Completion Footer */}
      {allCompleted && (
        <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F5] border-t border-[#EFEAE1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#166534] font-medium">
            Completaste los 4 pasos iniciales. Siempre podrás repetir esta guía desde Perfil.
          </p>
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex items-center justify-center px-3.5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Finalizar y ocultar
          </button>
        </div>
      )}
    </section>
  );
}
