import { ArrowRight, Download, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BrandMark } from './BrandMark';
import { MobileInstallModal } from './MobileInstallModal';

const SPECIMEN_ROWS = [
  {
    date: '1 dic',
    description: 'Nómina mensual',
    category: 'Salario',
    typeLabel: 'Ingreso',
    amount: '+ $ 4.800.000',
    isIncome: true,
  },
  {
    date: '1 dic',
    description: 'Canon de arrendamiento',
    category: 'Arriendo y vivienda',
    typeLabel: 'Gasto',
    amount: '− $ 1.450.000',
    isIncome: false,
  },
  {
    date: '29 nov',
    description: 'Mercado semanal',
    category: 'Mercado',
    typeLabel: 'Gasto',
    amount: '− $ 385.000',
    isIncome: false,
  },
  {
    date: '27 nov',
    description: 'Energía y acueducto',
    category: 'Servicios públicos',
    typeLabel: 'Gasto',
    amount: '− $ 214.000',
    isIncome: false,
  },
];

const SPECIMEN_BARS = [
  { name: 'Arriendo y vivienda', share: 62, amount: '$ 1.450.000', color: '#7A7167' },
  { name: 'Mercado', share: 24, amount: '$ 560.000', color: '#1B4D3E' },
  { name: 'Servicios públicos', share: 14, amount: '$ 326.000', color: '#A67432' },
];

interface LandingGateProps {
  onOpenLegalDocument?: (doc: 'privacy' | 'terms') => void;
}

export function LandingGate({ onOpenLegalDocument }: LandingGateProps) {
  const { signInWithGoogle, signingIn, authError } = useAuth();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [mobileModalOpen, setMobileModalOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col">
      {/* Top Bar: strict 3-zone editorial contract */}
      <header className="w-full border-b border-[#E5DFD5] bg-[#FAF8F5] pt-safe">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BrandMark size="md" />
            <span className="font-editorial text-xl font-semibold tracking-tight text-[#1C1917]">
              Kaudal
            </span>
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6B645C]">
            <a
              href="#enfoque"
              className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0"
            >
              Enfoque
            </a>
            <a
              href="#categorias"
              className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0"
            >
              Categorías
            </a>
            <a
              href="#privacidad"
              className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0"
            >
              Sincronización
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Conectando...' : 'Iniciar sesión'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Editorial Hero Split */}
      <main className="flex-1">
        <section className="max-w-[1200px] mx-auto px-6 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-stretch">
            {/* Left column: Value proposition & primary sign-in CTA */}
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#6B645C] mb-4">
                Finanzas personales · Peso colombiano (COP) · Nube privada
              </p>

              <h1 className="font-editorial text-4xl sm:text-5xl font-medium leading-[1.12] tracking-tight text-[#1C1917] mb-6">
                Tu libro diario de ingresos y gastos, sin ruido.
              </h1>

              <p className="text-base text-[#6B645C] leading-relaxed mb-8 max-w-md">
                Registra cada movimiento en segundos, organiza tus gastos por categoría y consulta el balance real de tu mes desde cualquier dispositivo.
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-3 min-h-[44px] text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>{signingIn ? 'Abriendo cuenta de Google...' : 'Continuar con Google'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>

                {!isInstalled && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isInstallable) {
                        void install();
                      } else {
                        setMobileModalOpen(true);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] text-sm font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isInstallable ? (
                      <>
                        <Download className="w-4 h-4 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                        <span>Instalar app</span>
                      </>
                    ) : (
                      <>
                        <Smartphone className="w-4 h-4 text-[#1B4D3E] shrink-0" aria-hidden="true" />
                        <span>Usar en el celular</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {authError && (
                <p role="alert" className="mt-4 text-sm text-[#B91C1C]">
                  {authError}
                </p>
              )}

              <p className="mt-6 text-xs text-[#8C847A] leading-relaxed max-w-sm">
                Al entrar por primera vez configuramos automáticamente tus categorías base en español para que puedas empezar de inmediato.
              </p>
            </div>

            {/* Right column: Clean editorial ledger specimen */}
            <div className="lg:col-span-7 flex">
              <div className="w-full bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-baseline justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
                    <div>
                      <p className="text-xs text-[#6B645C]">Vista previa · Libro mensual</p>
                      <p className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5">
                        Diciembre 2026
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[#6B645C]">Balance neto</p>
                      <p className="num-tabular text-xl font-semibold text-[#166534] mt-0.5">
                        + $ 2.751.000
                      </p>
                    </div>
                  </div>

                  {/* Sample ledger rows */}
                  <div className="divide-y divide-[#EFECE6] mt-2">
                    {SPECIMEN_ROWS.map((row) => (
                      <div
                        key={`${row.date}-${row.description}`}
                        className="py-3 flex items-center justify-between gap-4 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#1C1917] truncate">
                            {row.description}
                          </p>
                          <p className="text-xs text-[#6B645C] mt-0.5">
                            <span className="num-tabular">{row.date}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{row.category}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{row.typeLabel}</span>
                          </p>
                        </div>
                        <span
                          className={`num-tabular text-sm font-medium whitespace-nowrap shrink-0 ${
                            row.isIncome ? 'text-[#166534]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {row.amount}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Category breakdown strip */}
                <div className="pt-5 mt-5 border-t border-[#E5DFD5]">
                  <p className="text-xs font-medium text-[#6B645C] mb-3">
                    Distribución de gastos principales
                  </p>
                  <div className="space-y-2.5">
                    {SPECIMEN_BARS.map((bar) => (
                      <div key={bar.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#1C1917] font-medium">{bar.name}</span>
                          <span className="num-tabular text-[#6B645C]">
                            {bar.amount} · {bar.share}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#F3EFE8] rounded-sm overflow-hidden">
                          <div
                            className="h-full rounded-sm"
                            style={{ width: `${bar.share}%`, backgroundColor: bar.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three concise editorial pillars below the fold */}
        <section id="enfoque" className="border-t border-[#E5DFD5] bg-white">
          <div className="max-w-[1200px] mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-10">
            <div>
              <p className="num-tabular text-xs text-[#8C847A] mb-2">01.</p>
              <h2 className="font-editorial text-lg font-medium text-[#1C1917] mb-2">
                Registro directo en COP
              </h2>
              <p className="text-sm text-[#6B645C] leading-relaxed">
                Formato local sin decimales innecesarios, separación automática de miles y cifras alineadas en columna para lectura inmediata.
              </p>
            </div>
            <div id="categorias">
              <p className="num-tabular text-xs text-[#8C847A] mb-2">02.</p>
              <h2 className="font-editorial text-lg font-medium text-[#1C1917] mb-2">
                Claridad por categoría
              </h2>
              <p className="text-sm text-[#6B645C] leading-relaxed">
                Personaliza tus categorías de ingresos y gastos, identifica en qué rubro se concentra tu mes y filtra tu historial en un clic.
              </p>
            </div>
            <div id="privacidad">
              <p className="num-tabular text-xs text-[#8C847A] mb-2">03.</p>
              <h2 className="font-editorial text-lg font-medium text-[#1C1917] mb-2">
                Sincronizado y privado
              </h2>
              <p className="text-sm text-[#6B645C] leading-relaxed">
                Tus datos se guardan en la nube asociados únicamente a tu cuenta de Google con reglas de acceso estrictas por propietario.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5DFD5] bg-[#FAF8F5] pb-safe">
        <div className="max-w-[1200px] mx-auto px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#8C847A]">
          <span className="inline-flex items-center gap-2">
            <BrandMark size="xs" />
            <span>Kaudal · Libro personal de finanzas</span>
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="/privacidad"
              onClick={(e) => {
                if (onOpenLegalDocument) {
                  e.preventDefault();
                  onOpenLegalDocument('privacy');
                }
              }}
              className="hover:text-[#1C1917] transition-colors underline-offset-2 hover:underline"
            >
              Política de privacidad
            </a>
            <a
              href="/terminos"
              onClick={(e) => {
                if (onOpenLegalDocument) {
                  e.preventDefault();
                  onOpenLegalDocument('terms');
                }
              }}
              className="hover:text-[#1C1917] transition-colors underline-offset-2 hover:underline"
            >
              Términos y condiciones
            </a>
            <span>Moneda principal: COP</span>
          </div>
        </div>
      </footer>

      <MobileInstallModal
        open={mobileModalOpen}
        onClose={() => setMobileModalOpen(false)}
      />
    </div>
  );
}
