import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Calculator,
  CalendarDays,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Gauge,
  Images,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Mic,
  Moon,
  Newspaper,
  Plus,
  QrCode,
  Repeat,
  Scale,
  ScanLine,
  Search,
  Smartphone,
  Sparkles,
  Sun,
  Tags,
  Target,
  TrendingUp,
  UserCog,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { useTheme } from '../context/ThemeContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { UserProfile } from '../types/finance';
import { BrandMark } from './BrandMark';
import { MobileInstallModal } from './MobileInstallModal';

export type WorkspaceSection =
  | 'summary'
  | 'accounts'
  | 'transactions'
  | 'captures'
  | 'reports'
  | 'calendar'
  | 'planner'
  | 'budgets'
  | 'goals'
  | 'recurring'
  | 'debts'
  | 'categories'
  | 'calculator'
  | 'news'
  | 'legal_tax'
  | 'analyst'
  | 'profile';

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  userProfile?: UserProfile | null;
  pinEnabled?: boolean;
  onLockNow?: () => void;
  onOpenCommandPalette?: () => void;
  urgentAlertCount: number;
  totalAlertCount: number;
  onOpenAlerts: (tab?: 'digest' | 'alerts') => void;
  onOpenNewTransaction: () => void;
  onOpenCaptureTransaction: () => void;
  onOpenVoiceTransaction: () => void;
  onOpenDataTransfer: (tab?: 'export' | 'import' | 'backup') => void;
  children: ReactNode;
}

interface NavHubItem {
  id: WorkspaceSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  sections: WorkspaceSection[];
}

interface HubTabItem {
  id: WorkspaceSection;
  label: string;
  icon: typeof LayoutDashboard;
}

interface HubGroupConfig {
  hubLabel: string;
  defaultSection: WorkspaceSection;
  tabs: HubTabItem[];
}

const NAV_ITEMS: NavHubItem[] = [
  {
    id: 'summary',
    label: 'Resumen',
    shortLabel: 'Resumen',
    icon: LayoutDashboard,
    sections: ['summary'],
  },
  {
    id: 'accounts',
    label: 'Cuentas',
    shortLabel: 'Cuentas',
    icon: Wallet,
    sections: ['accounts'],
  },
  {
    id: 'transactions',
    label: 'Movimientos',
    shortLabel: 'Movimientos',
    icon: ArrowLeftRight,
    sections: ['transactions', 'captures'],
  },
  {
    id: 'recurring',
    label: 'Pagos y recurrentes',
    shortLabel: 'Pagos',
    icon: Repeat,
    sections: ['recurring', 'calendar'],
  },
  {
    id: 'budgets',
    label: 'Presupuestos y metas',
    shortLabel: 'Metas',
    icon: Target,
    sections: ['budgets', 'goals'],
  },
  {
    id: 'debts',
    label: 'Deudas y cobros',
    shortLabel: 'Deudas',
    icon: Landmark,
    sections: ['debts'],
  },
  {
    id: 'reports',
    label: 'Análisis y proyección',
    shortLabel: 'Análisis',
    icon: BarChart3,
    sections: ['reports', 'planner'],
  },
  {
    id: 'news',
    label: 'Noticias y mercados',
    shortLabel: 'Noticias',
    icon: Newspaper,
    sections: ['news'],
  },
  {
    id: 'legal_tax',
    label: 'Fiscal y herramientas',
    shortLabel: 'Fiscal CO',
    icon: Scale,
    sections: ['legal_tax', 'calculator'],
  },
  {
    id: 'analyst',
    label: 'Analista IA',
    shortLabel: 'Analista IA',
    icon: Sparkles,
    sections: ['analyst'],
  },
];

const HUB_GROUPS: HubGroupConfig[] = [
  {
    hubLabel: 'Movimientos',
    defaultSection: 'transactions',
    tabs: [
      { id: 'transactions', label: 'Libro de movimientos', icon: ArrowLeftRight },
      { id: 'captures', label: 'Capturas y recibos', icon: Images },
    ],
  },
  {
    hubLabel: 'Pagos y recurrentes',
    defaultSection: 'recurring',
    tabs: [
      { id: 'recurring', label: 'Gastos recurrentes', icon: Repeat },
      { id: 'calendar', label: 'Calendario de pagos', icon: CalendarDays },
    ],
  },
  {
    hubLabel: 'Presupuestos y metas',
    defaultSection: 'budgets',
    tabs: [
      { id: 'budgets', label: 'Presupuestos', icon: Gauge },
      { id: 'goals', label: 'Metas de ahorro', icon: Target },
    ],
  },
  {
    hubLabel: 'Análisis y proyección',
    defaultSection: 'reports',
    tabs: [
      { id: 'reports', label: 'Reportes y anual', icon: BarChart3 },
      { id: 'planner', label: 'Proyección y radar', icon: TrendingUp },
    ],
  },
  {
    hubLabel: 'Fiscal y herramientas',
    defaultSection: 'legal_tax',
    tabs: [
      { id: 'legal_tax', label: 'Fiscal y legal CO', icon: Scale },
      { id: 'calculator', label: 'Calculadora financiera', icon: Calculator },
    ],
  },
  {
    hubLabel: 'Perfil y ajustes',
    defaultSection: 'profile',
    tabs: [
      { id: 'profile', label: 'Perfil y preferencias', icon: UserCog },
      { id: 'categories', label: 'Categorías', icon: Tags },
    ],
  },
];

const MORE_SHEET_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
  sections: WorkspaceSection[];
}> = [
  {
    id: 'recurring',
    label: 'Pagos y recurrentes',
    description: 'Fijos y calendario de pagos',
    icon: Repeat,
    sections: ['recurring', 'calendar'],
  },
  {
    id: 'budgets',
    label: 'Presupuestos y metas',
    description: 'Topes del mes y objetivos',
    icon: Target,
    sections: ['budgets', 'goals'],
  },
  {
    id: 'debts',
    label: 'Deudas y cobros',
    description: 'Deudas, Me deben y plan',
    icon: Landmark,
    sections: ['debts'],
  },
  {
    id: 'reports',
    label: 'Análisis y proyección',
    description: 'Reportes anuales y radar',
    icon: BarChart3,
    sections: ['reports', 'planner'],
  },
  {
    id: 'news',
    label: 'Noticias y mercados',
    description: 'Resumen diario e inversiones',
    icon: Newspaper,
    sections: ['news'],
  },
  {
    id: 'legal_tax',
    label: 'Fiscal y herramientas',
    description: 'DIAN, 4x1000 y calculadora',
    icon: Scale,
    sections: ['legal_tax', 'calculator'],
  },
  {
    id: 'analyst',
    label: 'Analista IA',
    description: 'Diagnóstico y consultas',
    icon: Sparkles,
    sections: ['analyst'],
  },
  {
    id: 'categories',
    label: 'Categorías',
    description: 'Organizar ingresos y gastos',
    icon: Tags,
    sections: ['categories'],
  },
];

const MORE_SECTIONS: WorkspaceSection[] = [
  'news',
  'legal_tax',
  'reports',
  'calendar',
  'planner',
  'budgets',
  'goals',
  'recurring',
  'debts',
  'categories',
  'calculator',
  'analyst',
  'profile',
];

const SECTION_LABELS: Record<WorkspaceSection, string> = {
  summary: 'Resumen general',
  accounts: 'Cuentas y productos',
  transactions: 'Movimientos',
  captures: 'Capturas y recibos',
  reports: 'Reportes y anual',
  calendar: 'Calendario de pagos',
  planner: 'Proyección y radar',
  budgets: 'Presupuestos mensuales',
  goals: 'Metas de ahorro',
  recurring: 'Gastos recurrentes',
  debts: 'Deudas y cobros',
  categories: 'Categorías',
  calculator: 'Calculadora financiera',
  news: 'Noticias y mercados',
  legal_tax: 'Fiscal y legal (Colombia)',
  analyst: 'Analista financiero IA',
  profile: 'Perfil y preferencias',
};

export function AppShell({
  activeSection,
  onSelectSection,
  userProfile,
  pinEnabled = false,
  onLockNow,
  onOpenCommandPalette,
  urgentAlertCount,
  totalAlertCount,
  onOpenAlerts,
  onOpenNewTransaction,
  onOpenCaptureTransaction,
  onOpenVoiceTransaction,
  onOpenDataTransfer,
  children,
}: AppShellProps) {
  const { user, signOutUser } = useAuth();
  const { privacyMode, togglePrivacyMode } = usePrivacy();
  const { resolvedTheme, toggleDarkLight } = useTheme();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const displayName =
    userProfile?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Mi cuenta';
  const initial = displayName.charAt(0).toUpperCase();
  const customAvatarEmoji = userProfile?.avatarEmoji || '';
  const customAvatarColor = userProfile?.avatarColorHex || '#1B4D3E';

  const isMoreActive = moreSheetOpen || MORE_SECTIONS.includes(activeSection);
  const activeHub =
    HUB_GROUPS.find((hub) => hub.tabs.some((tab) => tab.id === activeSection)) ??
    null;
  const isProfileHubActive =
    activeSection === 'profile' || activeSection === 'categories';

  const handleNavClick = (section: WorkspaceSection) => {
    onSelectSection(section);
    setMoreSheetOpen(false);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleMobileHeaderInstallClick = async () => {
    if (isInstallable && !isInstalled) {
      await install();
      return;
    }
    setMobileModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex">
      {/* Desktop Fixed Sidebar (240px) */}
      <aside className="hidden lg:block w-[240px] shrink-0 bg-[#F3EFE8] border-r border-[#E5DFD5] sticky top-0 h-screen overflow-hidden">
        <div className="flex flex-col h-full">
          {/* Brand Wordmark */}
          <div className="h-16 px-5 flex items-center justify-between border-b border-[#E5DFD5] shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('summary')}
              className="inline-flex items-center gap-2.5 cursor-pointer whitespace-nowrap group"
            >
              <BrandMark size="md" />
              <span className="font-editorial text-xl font-semibold tracking-tight text-[#1C1917] group-hover:text-[#1B4D3E] transition-colors">
                Kaudal
              </span>
            </button>
          </div>

          {/* Navigation Links */}
          <nav
            aria-label="Navegación principal"
            className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.sections.includes(activeSection);
              return (
                <button
                  key={item.id}
                  type="button"
                  data-tour-target={
                    item.id === 'summary'
                      ? 'nav-summary'
                      : item.id === 'accounts'
                        ? 'nav-accounts'
                        : item.id === 'analyst'
                          ? 'nav-analyst'
                          : undefined
                  }
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-[#1B4D3E] border border-[#E5DFD5]'
                      : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#EAE4DA]/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Mobile / PWA Access + Account Footer */}
          <div className="p-4 border-t border-[#E5DFD5] space-y-3">
            <div className="space-y-1.5">
              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={() => {
                    void install();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Instalar app</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenDataTransfer('export')}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                <span>Exportar / Importar</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileModalOpen(true)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                <span>Usar en el celular</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[#E5DFD5]">
              <button
                type="button"
                onClick={() => handleNavClick('profile')}
                aria-current={isProfileHubActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 mb-2 p-2 -mx-1 rounded-lg text-left transition-colors cursor-pointer border ${
                  isProfileHubActive
                    ? 'bg-white border-[#E5DFD5]'
                    : 'border-transparent hover:bg-[#EAE4DA]/60'
                }`}
                title="Abrir perfil, ajustes, categorías, PIN y reglas"
              >
                {!customAvatarEmoji && user?.photoURL && !avatarFailed ? (
                  <img
                    src={user.photoURL}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-9 h-9 rounded-full object-cover border border-[#E5DFD5] shrink-0"
                  />
                ) : (
                  <div
                    className="w-9 h-9 rounded-full text-white text-sm font-medium flex items-center justify-center shrink-0"
                    style={{ backgroundColor: customAvatarColor }}
                  >
                    {customAvatarEmoji || initial}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1C1917] truncate">
                    {displayName}
                  </p>
                  <p
                    className={`text-xs truncate ${
                      isProfileHubActive ? 'text-[#1B4D3E] font-medium' : 'text-[#6B645C]'
                    }`}
                  >
                    Perfil, ajustes y categorías
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  void signOutUser();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#EAE4DA]/70 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Header Bar */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-[#FAF8F5]/95 backdrop-blur-xs border-b border-[#E5DFD5] px-4 sm:px-8 flex items-center justify-between gap-3 pt-safe">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => handleNavClick('summary')}
              className="lg:hidden inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BrandMark size="sm" />
              <span className="font-editorial text-lg font-semibold tracking-tight text-[#1C1917]">
                Kaudal
              </span>
            </button>
            <span
              className="lg:hidden text-[#C7BEB2] shrink-0"
              aria-hidden="true"
            >
              /
            </span>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#8C847A] hidden lg:inline whitespace-nowrap">
                Kaudal
              </span>
              <span
                className="text-[#C7BEB2] hidden lg:inline"
                aria-hidden="true"
              >
                /
              </span>
              {activeHub && activeHub.defaultSection !== activeSection && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavClick(activeHub.defaultSection)}
                    className="hidden lg:inline text-[#8C847A] hover:text-[#1C1917] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {activeHub.hubLabel}
                  </button>
                  <span
                    className="text-[#C7BEB2] hidden lg:inline"
                    aria-hidden="true"
                  >
                    /
                  </span>
                </>
              )}
              <span className="font-medium text-[#1C1917] truncate">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global Quick Search (Ctrl+K) */}
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Buscar en Kaudal (Ctrl+K)"
                title="Búsqueda rápida (Ctrl+K)"
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] w-[38px] xl:w-auto xl:px-3 bg-white border border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline text-[#8C847A]">Buscar</span>
                <span className="hidden 2xl:inline text-[10px] text-[#8C847A] pl-1">
                  Ctrl K
                </span>
              </button>
            )}

            {/* Quick Dark / Light Mode Toggle */}
            <button
              type="button"
              onClick={toggleDarkLight}
              aria-label={
                resolvedTheme === 'dark'
                  ? 'Cambiar a modo claro'
                  : 'Cambiar a modo oscuro'
              }
              title={
                resolvedTheme === 'dark' ? 'Modo claro' : 'Modo oscuro'
              }
              className="inline-flex items-center justify-center min-h-[38px] w-[38px] bg-white border border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer shrink-0"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </button>

            {/* Quick PIN Lock Button (only shown when user configured a PIN) */}
            {pinEnabled && onLockNow && (
              <button
                type="button"
                onClick={onLockNow}
                aria-label="Bloquear con PIN ahora"
                title="Bloquear pantalla con PIN"
                className="inline-flex items-center justify-center min-h-[38px] w-[38px] bg-white border border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            )}

            {/* Smart Alerts & Weekly Digest Bell Button */}
            <button
              type="button"
              onClick={() =>
                onOpenAlerts(totalAlertCount > 0 ? 'alerts' : 'digest')
              }
              aria-label={
                urgentAlertCount > 0
                  ? `Abrir alertas y resumen semanal (${urgentAlertCount} urgentes)`
                  : 'Abrir resumen semanal y alertas'
              }
              title="Resumen semanal y alertas"
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border text-xs lg:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                urgentAlertCount > 0
                  ? 'px-2.5 bg-[#B91C1C]/8 border-[#B91C1C]/30 text-[#B91C1C] hover:bg-[#B91C1C]/12'
                  : 'w-[38px] bg-white border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8]'
              }`}
            >
              <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
              {urgentAlertCount > 0 && (
                <span className="num-tabular text-xs font-semibold">
                  {urgentAlertCount}
                </span>
              )}
            </button>

            {/* Global Privacy Mode Eye Toggle (Mobile & Desktop) */}
            <button
              type="button"
              onClick={togglePrivacyMode}
              aria-pressed={privacyMode}
              aria-label={
                privacyMode
                  ? 'Mostrar saldos y montos'
                  : 'Ocultar saldos y montos'
              }
              title={
                privacyMode
                  ? 'Mostrar saldos (Shift+P)'
                  : 'Ocultar saldos (Shift+P)'
              }
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] lg:min-h-[38px] rounded-lg border text-xs lg:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                privacyMode
                  ? 'px-2.5 lg:px-3 bg-[#1B4D3E]/10 border-[#1B4D3E]/40 text-[#1B4D3E] hover:bg-[#1B4D3E]/15'
                  : 'w-[38px] lg:w-auto lg:px-3 bg-white border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8]'
              }`}
            >
              {privacyMode ? (
                <>
                  <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline">Ocultos</span>
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="hidden xl:inline">Privacidad</span>
                </>
              )}
            </button>

            {/* Mobile quick 1-tap voice capture button */}
            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                onOpenVoiceTransaction();
              }}
              aria-label="Dictar movimiento por voz"
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[38px] text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Dictar</span>
            </button>

            {/* Mobile quick screenshot upload button */}
            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                onOpenCaptureTransaction();
              }}
              aria-label="Subir captura de movimiento"
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[38px] text-xs font-medium text-[#1B4D3E] bg-white hover:bg-[#F3EFE8] border border-[#1B4D3E]/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">Captura</span>
            </button>

            {/* Mobile compact install/QR action */}
            {!isInstalled && (
              <button
                type="button"
                onClick={() => {
                  void handleMobileHeaderInstallClick();
                }}
                aria-label={isInstallable ? 'Instalar app' : 'Usar en el celular'}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {isInstallable ? (
                  <>
                    <Download className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Instalar</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">En el cel</span>
                  </>
                )}
              </button>
            )}

            {/* Desktop 1-tap voice capture CTA */}
            <button
              type="button"
              onClick={onOpenVoiceTransaction}
              className="hidden lg:inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#1B4D3E] bg-white hover:bg-[#F3EFE8] border border-[#1B4D3E]/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Dictar por voz</span>
            </button>

            {/* Desktop quick screenshot upload CTA */}
            <button
              type="button"
              onClick={onOpenCaptureTransaction}
              className="hidden lg:inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ScanLine className="w-4 h-4 text-[#1B4D3E] shrink-0" aria-hidden="true" />
              <span>Subir captura</span>
            </button>

            {/* Desktop Primary CTA (on mobile, central '+' in bottom bar is the primary CTA) */}
            <button
              type="button"
              data-tour-target="quick-add-tx"
              onClick={onOpenNewTransaction}
              className="hidden lg:inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Registrar movimiento</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1160px] mx-auto px-4 sm:px-8 pt-5 pb-24 lg:py-8">
          {activeHub && (
            <div
              role="tablist"
              aria-label={`Vistas dentro de ${activeHub.hubLabel}`}
              className="flex items-center gap-1 border-b border-[#E5DFD5] mb-6 overflow-x-auto"
            >
              {activeHub.tabs.map((tab) => {
                const TabIcon = tab.icon;
                const isTabActive = activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isTabActive}
                    onClick={() => handleNavClick(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2.5 -mb-px text-sm border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isTabActive
                        ? 'border-[#1B4D3E] text-[#1B4D3E] font-medium'
                        : 'border-transparent text-[#6B645C] hover:text-[#1C1917] hover:border-[#D6CEC2]'
                    }`}
                  >
                    <TabIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (5 ergonomically spaced targets) */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E5DFD5] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
          {/* Tab 1: Resumen */}
          <button
            type="button"
            data-tour-target="mobile-nav-summary"
            onClick={() => handleNavClick('summary')}
            aria-current={activeSection === 'summary' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors cursor-pointer ${
              activeSection === 'summary' && !moreSheetOpen
                ? 'text-[#1B4D3E]'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" aria-hidden="true" />
            <span>Resumen</span>
          </button>

          {/* Tab 2: Cuentas */}
          <button
            type="button"
            data-tour-target="mobile-nav-accounts"
            onClick={() => handleNavClick('accounts')}
            aria-current={activeSection === 'accounts' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors cursor-pointer ${
              activeSection === 'accounts' && !moreSheetOpen
                ? 'text-[#1B4D3E]'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <Wallet className="w-5 h-5" aria-hidden="true" />
            <span>Cuentas</span>
          </button>

          {/* Center Action: Quick Add Movement */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              data-tour-target="mobile-quick-add-tx"
              onClick={() => {
                setMoreSheetOpen(false);
                onOpenNewTransaction();
              }}
              aria-label="Registrar movimiento"
              className="h-11 w-11 rounded-xl bg-[#1B4D3E] hover:bg-[#143D31] active:scale-95 text-white flex items-center justify-center shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Tab 4: Movimientos (incluye Capturas) */}
          <button
            type="button"
            onClick={() => handleNavClick('transactions')}
            aria-current={
              activeSection === 'transactions' || activeSection === 'captures'
                ? 'page'
                : undefined
            }
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors cursor-pointer ${
              (activeSection === 'transactions' || activeSection === 'captures') &&
              !moreSheetOpen
                ? 'text-[#1B4D3E]'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <ArrowLeftRight className="w-5 h-5" aria-hidden="true" />
            <span>Movim.</span>
          </button>

          {/* Tab 5: Más (Bottom Sheet) */}
          <button
            type="button"
            data-tour-target="mobile-nav-more"
            onClick={() => setMoreSheetOpen((prev) => !prev)}
            aria-expanded={moreSheetOpen}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors cursor-pointer ${
              isMoreActive
                ? 'text-[#1B4D3E]'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <LayoutGrid className="w-5 h-5" aria-hidden="true" />
            <span>Más</span>
          </button>
        </div>
      </nav>

      {/* Mobile "Más" Bottom Sheet */}
      {moreSheetOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Más secciones y opciones"
        >
          <div
            className="fixed inset-0 bg-[#1C1917]/35 backdrop-blur-[1px]"
            onClick={() => setMoreSheetOpen(false)}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-h-[85vh] flex flex-col bg-[#FAF8F5] border-t border-[#E5DFD5] rounded-t-2xl shadow-xl pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
            {/* Grab Handle */}
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#D6CEC2]" />
            </div>

            <div className="px-5 pt-2 pb-3 flex items-center justify-between border-b border-[#E5DFD5] shrink-0">
              <span className="font-editorial text-lg font-medium text-[#1C1917]">
                Más secciones
              </span>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label="Cerrar panel"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* 2x4 Hub Grid */}
              <div className="grid grid-cols-2 gap-3">
                {MORE_SHEET_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.sections.includes(activeSection);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`flex flex-col items-start gap-1.5 p-3.5 min-h-[76px] rounded-xl border text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white border-[#1B4D3E] text-[#1B4D3E]'
                          : 'bg-white border-[#E5DFD5] text-[#1C1917] hover:bg-[#F7F4EE]'
                      }`}
                    >
                      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-medium leading-tight">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-[#6B645C] mt-0.5">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Data Export/Import & PWA Install / QR Row */}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenDataTransfer('export');
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 min-h-[46px] bg-white border border-[#E5DFD5] hover:bg-[#F7F4EE] rounded-xl transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-sm font-medium text-[#1C1917]">
                    <FileSpreadsheet className="w-4 h-4 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                    <span>Exportar PDF / Excel e importar CSV</span>
                  </span>
                </button>

                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreSheetOpen(false);
                      void install();
                    }}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-xl transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Instalar Kaudal en este celular</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    setMobileModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 min-h-[46px] bg-white border border-[#E5DFD5] hover:bg-[#F7F4EE] rounded-xl transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-sm font-medium text-[#1C1917]">
                    <QrCode className="w-4 h-4 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                    <span>
                      {isInstalled
                        ? 'Compartir código QR y enlace'
                        : 'Guía de instalación y código QR'}
                    </span>
                  </span>
                </button>
              </div>

              {/* Account + Sign Out */}
              <div className="pt-3 border-t border-[#E5DFD5] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleNavClick('profile')}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  {!customAvatarEmoji && user?.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-9 h-9 rounded-full object-cover border border-[#E5DFD5] shrink-0"
                    />
                  ) : (
                    <div
                      className="w-9 h-9 rounded-full text-white text-sm font-medium flex items-center justify-center shrink-0"
                      style={{ backgroundColor: customAvatarColor }}
                    >
                      {customAvatarEmoji || initial}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1C1917] truncate">
                      {displayName}
                    </p>
                    <p className="text-xs text-[#6B645C] truncate">
                      Perfil y ajustes · COP
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    void signOutUser();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-white border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Salir</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile QR + Install Guide Modal */}
      <MobileInstallModal
        open={mobileModalOpen}
        onClose={() => setMobileModalOpen(false)}
      />
    </div>
  );
}
