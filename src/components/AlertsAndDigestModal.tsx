import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  HandCoins,
  PieChart,
  Repeat,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  type AlertLeadDays,
  type AlertPreferences,
  type SmartAlertItem,
  type SmartAlertKind,
  type WeeklyDigestResult,
} from '../utils/alertsAndDigest';
import { formatCOP, formatShortDate } from '../utils/format';
import type { WorkspaceSection } from './AppShell';

export type AlertsModalTab = 'digest' | 'alerts';

interface AlertsAndDigestModalProps {
  open: boolean;
  initialTab?: AlertsModalTab;
  digest: WeeklyDigestResult;
  alerts: SmartAlertItem[];
  prefs: AlertPreferences;
  onChangePrefs: (next: AlertPreferences) => void;
  onNavigate: (section: WorkspaceSection) => void;
  onClose: () => void;
  onShowToast?: (message: string) => void;
}

const LEAD_DAY_OPTIONS: AlertLeadDays[] = [1, 3, 5, 7];

function getAlertIcon(kind: SmartAlertKind) {
  switch (kind) {
    case 'credit_card':
      return CreditCard;
    case 'recurring':
      return Repeat;
    case 'budget':
      return PieChart;
    case 'receivable':
      return HandCoins;
    case 'debt':
    default:
      return CalendarClock;
  }
}

export function AlertsAndDigestModal({
  open,
  initialTab = 'digest',
  digest,
  alerts,
  prefs,
  onChangePrefs,
  onNavigate,
  onClose,
  onShowToast,
}: AlertsAndDigestModalProps) {
  const [activeTab, setActiveTab] = useState<AlertsModalTab>(initialTab);
  const [showPrefs, setShowPrefs] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setShowPrefs(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const urgentCount = alerts.filter((a) => a.severity === 'urgent').length;
  const maxDailyExpense = Math.max(
    1,
    ...digest.dailyBars.map((b) => b.expense),
  );

  const notificationsSupported =
    typeof window !== 'undefined' && 'Notification' in window;
  const notificationPermission = notificationsSupported
    ? window.Notification.permission
    : 'denied';

  const handleToggleBrowserNotifications = async () => {
    if (!notificationsSupported) {
      onShowToast?.('Este navegador no soporta notificaciones locales.');
      return;
    }

    if (prefs.browserNotifications) {
      onChangePrefs({ ...prefs, browserNotifications: false });
      onShowToast?.('Notificaciones en este dispositivo desactivadas.');
      return;
    }

    if (window.Notification.permission === 'granted') {
      onChangePrefs({ ...prefs, browserNotifications: true });
      onShowToast?.('Notificaciones locales activadas.');
      return;
    }

    if (window.Notification.permission === 'denied') {
      onShowToast?.(
        'Las notificaciones están bloqueadas en la configuración del navegador.',
      );
      return;
    }

    try {
      const result = await window.Notification.requestPermission();
      if (result === 'granted') {
        onChangePrefs({ ...prefs, browserNotifications: true });
        onShowToast?.('Notificaciones locales activadas para avisos urgentes.');
      } else {
        onChangePrefs({ ...prefs, browserNotifications: false });
        onShowToast?.('No se otorgó permiso para notificaciones del navegador.');
      }
    } catch {
      onShowToast?.('No fue posible solicitar permisos de notificación.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="alerts-digest-modal-title"
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-[#E5DFD5] shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="alerts-digest-modal-title"
                className="font-editorial text-xl font-medium text-[#1C1917] leading-tight"
              >
                Resumen semanal y alertas
              </h2>
              <p className="text-xs text-[#6B645C] truncate">
                Pulso de tus últimos 7 días y próximos vencimientos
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

        {/* Segmented Tabs */}
        <div className="px-6 pt-4 pb-2 flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center p-1 bg-[#F3EFE8] rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('digest')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'digest'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              Resumen semanal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                activeTab === 'alerts'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              <span>Alertas inteligentes</span>
              {alerts.length > 0 && (
                <span
                  className={`num-tabular text-[11px] font-semibold ${
                    urgentCount > 0 ? 'text-[#B91C1C]' : 'text-[#1B4D3E]'
                  }`}
                >
                  ({alerts.length})
                </span>
              )}
            </button>
          </div>

          {activeTab === 'alerts' && (
            <button
              type="button"
              onClick={() => setShowPrefs((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                showPrefs
                  ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                  : 'bg-[#FAF8F5] text-[#1C1917] border-[#E5DFD5] hover:bg-[#F3EFE8]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Configurar avisos</span>
            </button>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="px-6 py-4 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'digest' ? (
            <>
              {/* Headline & Insight */}
              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-medium text-[#1B4D3E]">
                    Así te fue esta semana · {digest.rangeLabel}
                  </span>
                  <span className="text-xs num-tabular text-[#6B645C]">
                    {digest.txCount}{' '}
                    {digest.txCount === 1 ? 'movimiento' : 'movimientos'}
                  </span>
                </div>
                <p className="text-sm text-[#1C1917] leading-relaxed">
                  {digest.insightText}
                </p>
              </div>

              {/* 3 KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border border-[#E5DFD5] bg-white">
                  <p className="text-xs text-[#6B645C] mb-1">Gasto (7 días)</p>
                  <p className="text-xl font-semibold num-tabular text-[#B91C1C]">
                    {formatCOP(digest.totalExpense)}
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-1 flex items-center gap-1">
                    {digest.expenseDeltaPct !== null ? (
                      <>
                        {digest.expenseDeltaCOP <= 0 ? (
                          <TrendingDown
                            className="w-3.5 h-3.5 text-[#166534] shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <TrendingUp
                            className="w-3.5 h-3.5 text-[#B91C1C] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={
                            digest.expenseDeltaCOP <= 0
                              ? 'text-[#166534] font-medium'
                              : 'text-[#B91C1C] font-medium'
                          }
                        >
                          {digest.expenseDeltaPct > 0 ? '+' : ''}
                          {digest.expenseDeltaPct}%
                        </span>
                        <span>vs. sem. ant.</span>
                      </>
                    ) : (
                      <span>Sin referencia previa</span>
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-[#E5DFD5] bg-white">
                  <p className="text-xs text-[#6B645C] mb-1">
                    Ingresos (7 días)
                  </p>
                  <p className="text-xl font-semibold num-tabular text-[#166534]">
                    {formatCOP(digest.totalIncome)}
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-1 num-tabular">
                    Semana ant.: {formatCOP(digest.prevIncome)}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-[#E5DFD5] bg-white">
                  <p className="text-xs text-[#6B645C] mb-1">Balance neto</p>
                  <p
                    className={`text-xl font-semibold num-tabular ${
                      digest.netFlow >= 0 ? 'text-[#1B4D3E]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatCOP(digest.netFlow, {
                      showSign: digest.netFlow !== 0,
                    })}
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-1">
                    {digest.expenseCount}{' '}
                    {digest.expenseCount === 1 ? 'gasto' : 'gastos'} registrados
                  </p>
                </div>
              </div>

              {/* 7-Day Daily Expense Bar Chart */}
              <div className="p-4 rounded-xl border border-[#E5DFD5] bg-white">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-medium text-[#6B645C]">
                    Ritmo diario de gastos (últimos 7 días)
                  </h3>
                  <span className="text-[11px] num-tabular text-[#8C847A]">
                    Promedio:{' '}
                    {formatCOP(Math.round(digest.totalExpense / 7))}/día
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
                  {digest.dailyBars.map((bar) => {
                    const heightPct =
                      bar.expense > 0
                        ? Math.max(10, Math.round((bar.expense / maxDailyExpense) * 100))
                        : 4;
                    return (
                      <div
                        key={bar.dateKey}
                        className="flex flex-col items-center gap-1.5 h-full justify-end"
                        title={`${bar.weekdayShort} ${bar.dayNumber}: ${formatCOP(bar.expense)}`}
                      >
                        <div className="w-full flex-1 flex items-end justify-center">
                          <div
                            className={`w-full max-w-[28px] rounded-t-md transition-all ${
                              bar.expense === 0
                                ? 'bg-[#F0ECE4]'
                                : bar.isToday
                                  ? 'bg-[#1B4D3E]'
                                  : 'bg-[#1B4D3E]/55'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <div className="text-center leading-tight">
                          <p
                            className={`text-[11px] font-medium ${
                              bar.isToday ? 'text-[#1B4D3E]' : 'text-[#6B645C]'
                            }`}
                          >
                            {bar.weekdayShort}
                          </p>
                          <p className="text-[10px] num-tabular text-[#8C847A]">
                            {bar.dayNumber}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Highlights: Top Category & Biggest Expense */}
              {(digest.topCategory || digest.biggestExpense) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {digest.topCategory && (
                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5]">
                      <p className="text-[11px] text-[#6B645C] mb-1">
                        Categoría con mayor gasto
                      </p>
                      <p className="text-sm font-medium text-[#1C1917]">
                        {digest.topCategory.name}
                      </p>
                      <p className="text-xs num-tabular text-[#6B645C] mt-0.5">
                        <span className="font-semibold text-[#1C1917]">
                          {formatCOP(digest.topCategory.amount)}
                        </span>{' '}
                        · {digest.topCategory.sharePct}% de la semana
                      </p>
                    </div>
                  )}

                  {digest.biggestExpense && (
                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5]">
                      <p className="text-[11px] text-[#6B645C] mb-1">
                        Gasto individual más alto
                      </p>
                      <p className="text-sm font-medium text-[#1C1917] truncate">
                        {digest.biggestExpense.description}
                      </p>
                      <p className="text-xs num-tabular text-[#6B645C] mt-0.5">
                        <span className="font-semibold text-[#B91C1C]">
                          {formatCOP(digest.biggestExpense.amount)}
                        </span>{' '}
                        · {formatShortDate(digest.biggestExpense.date)}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Navigation Links */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0ECE4]">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate('planner');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                >
                  <span>Abrir radar de gastos hormiga y proyección</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate('transactions');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                >
                  <span>Ver todos los movimientos</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Optional Preferences Panel */}
              {showPrefs && (
                <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] space-y-4">
                  <div>
                    <p className="text-xs font-medium text-[#1C1917] mb-2">
                      Avisar con anticipación de:
                    </p>
                    <div className="inline-flex items-center p-1 bg-white border border-[#E5DFD5] rounded-lg">
                      {LEAD_DAY_OPTIONS.map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() =>
                            onChangePrefs({ ...prefs, leadDays: days })
                          }
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer num-tabular ${
                            prefs.leadDays === days
                              ? 'bg-[#1B4D3E] text-white'
                              : 'text-[#6B645C] hover:text-[#1C1917]'
                          }`}
                        >
                          {days} {days === 1 ? 'día' : 'días'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {(
                      [
                        {
                          key: 'alertCreditCards',
                          label: 'Cortes y pagos de tarjetas de crédito',
                        },
                        {
                          key: 'alertRecurring',
                          label: 'Gastos recurrentes y suscripciones',
                        },
                        {
                          key: 'alertBudgets',
                          label: 'Topes de presupuestos mensuales',
                        },
                        {
                          key: 'alertDebts',
                          label: 'Vencimientos de deudas',
                        },
                        {
                          key: 'alertReceivables',
                          label: 'Cobros pendientes ("Me deben")',
                        },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-[#1C1917] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={prefs[item.key]}
                          onChange={(e) =>
                            onChangePrefs({
                              ...prefs,
                              [item.key]: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-[#D8D0C4] text-[#1B4D3E] focus:ring-[#1B4D3E]"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#1C1917]">
                        Notificaciones en este dispositivo
                      </p>
                      <p className="text-[11px] text-[#6B645C]">
                        {!notificationsSupported
                          ? 'No disponible en este navegador.'
                          : notificationPermission === 'denied'
                            ? 'Bloqueadas en la configuración del navegador.'
                            : prefs.browserNotifications
                              ? 'Activadas: recibirás un resumen si hay avisos urgentes al abrir Kaudal.'
                              : 'Actívalas para recibir un aviso cuando haya pagos urgentes hoy.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleBrowserNotifications()}
                      disabled={!notificationsSupported}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                        prefs.browserNotifications
                          ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                          : 'bg-white text-[#1B4D3E] border-[#1B4D3E]/35 hover:bg-[#F3EFE8]'
                      }`}
                    >
                      <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {prefs.browserNotifications ? 'Activadas' : 'Activar'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Alerts List */}
              {alerts.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <CheckCircle2
                    className="w-8 h-8 text-[#1B4D3E] mx-auto"
                    aria-hidden="true"
                  />
                  <h3 className="font-editorial text-xl font-medium text-[#1C1917]">
                    Todo al día en los próximos {prefs.leadDays}{' '}
                    {prefs.leadDays === 1 ? 'día' : 'días'}
                  </h3>
                  <p className="text-sm text-[#6B645C] max-w-md mx-auto">
                    No tienes tarjetas por vencer, pagos recurrentes pendientes ni
                    presupuestos en zona de alerta.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#F0ECE4] border border-[#E5DFD5] rounded-xl overflow-hidden">
                  {alerts.map((alert) => {
                    const Icon = getAlertIcon(alert.kind);
                    const isUrgent = alert.severity === 'urgent';
                    const isWarning = alert.severity === 'warning';
                    return (
                      <div
                        key={alert.id}
                        className="p-4 bg-white hover:bg-[#FAF8F5]/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              isUrgent
                                ? 'bg-[#B91C1C]/10 text-[#B91C1C]'
                                : isWarning
                                  ? 'bg-[#A67432]/12 text-[#8C5B1B]'
                                  : 'bg-[#1B4D3E]/10 text-[#1B4D3E]'
                            }`}
                          >
                            {isUrgent ? (
                              <AlertTriangle
                                className="w-4 h-4"
                                aria-hidden="true"
                              />
                            ) : (
                              <Icon className="w-4 h-4" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#1C1917] leading-snug">
                              {alert.title}
                            </p>
                            <p className="text-xs text-[#6B645C] mt-0.5">
                              {alert.detail}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 pl-12 sm:pl-0 shrink-0">
                          {alert.amountCOP > 0 && (
                            <span
                              className={`text-sm font-semibold num-tabular ${
                                isUrgent
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#1C1917]'
                              }`}
                            >
                              {formatCOP(alert.amountCOP)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigate(alert.targetSection);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                          >
                            <span>{alert.actionLabel}</span>
                            <ArrowRight
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
