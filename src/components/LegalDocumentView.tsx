import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { useEffect } from 'react';
import { BrandMark } from './BrandMark';

export type LegalDocumentType = 'privacy' | 'terms';

interface LegalDocumentViewProps {
  document: LegalDocumentType;
  isAuthenticated: boolean;
  onSwitchDocument: (next: LegalDocumentType) => void;
  onBack: () => void;
}

const LAST_UPDATED_LABEL = 'Diciembre de 2026';

export function LegalDocumentView({
  document,
  isAuthenticated,
  onSwitchDocument,
  onBack,
}: LegalDocumentViewProps) {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [document]);

  const isPrivacy = document === 'privacy';

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col">
      <header className="sticky top-0 z-20 border-b border-[#E5DFD5] bg-[#FAF8F5]/95 backdrop-blur-sm pt-safe">
        <div className="max-w-[920px] mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isAuthenticated ? 'Volver a la app' : 'Volver al inicio'}</span>
            </button>
            <span className="hidden sm:inline-flex items-center gap-2 min-w-0">
              <BrandMark size="sm" />
              <span className="font-editorial text-lg font-semibold text-[#1C1917] truncate">
                Kaudal
              </span>
            </span>
          </div>

          <nav
            aria-label="Documentos legales"
            className="flex items-center gap-1.5 shrink-0"
          >
            <a
              href="/privacidad"
              onClick={(e) => {
                e.preventDefault();
                onSwitchDocument('privacy');
              }}
              aria-current={isPrivacy ? 'page' : undefined}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                isPrivacy
                  ? 'bg-[#1B4D3E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#EFEAE1]/70'
              }`}
            >
              Privacidad
            </a>
            <a
              href="/terminos"
              onClick={(e) => {
                e.preventDefault();
                onSwitchDocument('terms');
              }}
              aria-current={!isPrivacy ? 'page' : undefined}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                !isPrivacy
                  ? 'bg-[#1B4D3E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#EFEAE1]/70'
              }`}
            >
              Términos
            </a>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-[920px] w-full mx-auto px-5 sm:px-6 py-10 sm:py-14">
        <article className="bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-10 space-y-8">
          <header className="pb-6 border-b border-[#EFEAE1] space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1B4D3E]">
              {isPrivacy ? (
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              ) : (
                <FileText className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isPrivacy
                  ? 'Protección de datos y privacidad'
                  : 'Condiciones de uso del servicio'}
              </span>
            </div>
            <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#1C1917]">
              {isPrivacy
                ? 'Política de Privacidad de Kaudal'
                : 'Términos y Condiciones de Uso'}
            </h1>
            <p className="text-xs text-[#6B645C]">
              Última actualización: {LAST_UPDATED_LABEL} · Aplicación web y móvil Kaudal
            </p>
          </header>

          {isPrivacy ? <PrivacyPolicyBody /> : <TermsOfServiceBody />}
        </article>
      </main>

      <footer className="border-t border-[#E5DFD5] bg-[#FAF8F5] pb-safe">
        <div className="max-w-[920px] mx-auto px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#8C847A]">
          <span className="inline-flex items-center gap-2">
            <BrandMark size="xs" />
            <span>Kaudal · Finanzas personales en Colombia</span>
          </span>
          <div className="flex items-center gap-4">
            <a
              href="/privacidad"
              onClick={(e) => {
                e.preventDefault();
                onSwitchDocument('privacy');
              }}
              className="hover:text-[#1C1917] underline-offset-2 hover:underline"
            >
              Política de privacidad
            </a>
            <a
              href="/terminos"
              onClick={(e) => {
                e.preventDefault();
                onSwitchDocument('terms');
              }}
              className="hover:text-[#1C1917] underline-offset-2 hover:underline"
            >
              Términos y condiciones
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function PrivacyPolicyBody() {
  return (
    <div className="space-y-7 text-sm text-[#3F3A34] leading-relaxed">
      <p>
        En <strong>Kaudal</strong> respetamos tu privacidad y diseñamos nuestra aplicación para que tengas control total sobre tu información financiera personal. Esta política explica qué datos recopilamos, cómo se almacenan, cuándo se usan servicios de terceros y cómo puedes exportar o eliminar tu cuenta de forma permanente.
      </p>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          1. Información que recopilamos
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Datos de tu cuenta de Google:</strong> al iniciar sesión con Google recibimos tu identificador único de usuario, correo electrónico, nombre visible y foto de perfil (si está disponible) únicamente para autenticar tu sesión y asociar tus registros privados.
          </li>
          <li>
            <strong>Información financiera que tú registras:</strong> cuentas, saldos, movimientos de ingresos y gastos, categorías, presupuestos, deudas y abonos, gastos fijos, cuentas por cobrar, metas de ahorro, reglas automáticas y preferencias de configuración.
          </li>
          <li>
            <strong>Contenido enviado a funciones opcionales:</strong> imágenes de recibos o capturas bancarias, notas de voz o consultas escritas al Analista IA únicamente cuando decides usar esas herramientas.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          2. Almacenamiento en la nube y en tu dispositivo
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Nube privada (Firebase / Google Cloud):</strong> tus registros financieros sincronizados se guardan en Cloud Firestore protegidos con reglas estrictas de aislamiento por propietario: solo tu cuenta autenticada puede leer, modificar o eliminar tus documentos.
          </li>
          <li>
            <strong>Almacenamiento local en tu dispositivo:</strong> el bloqueo rápido con PIN de 4 dígitos se guarda únicamente en tu dispositivo mediante un resumen criptográfico SHA-256 local. Las imágenes de recibos o capturas archivadas en la galería se almacenan en la base de datos local del navegador (IndexedDB) y no se guardan como archivos binarios en la base de datos remota.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          3. Uso de Inteligencia Artificial y servicios de terceros
        </h2>
        <p>
          No vendemos, alquilamos ni compartimos tu información financiera con anunciantes ni intermediarios de datos. Utilizamos proveedores externos estrictamente necesarios para operar las funciones que tú activas:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Firebase Authentication y Cloud Firestore (Google):</strong> inicio de sesión seguro con Google y sincronización en la nube.
          </li>
          <li>
            <strong>Google Gemini (a través del servidor de Kaudal):</strong> cuando usas el lector de capturas, el dictado por voz, el Analista financiero IA o el resumen de noticias económicas, la solicitud viaja autenticada a nuestro servidor y se procesa para devolverte el resultado.
          </li>
          <li>
            <strong>Cotizaciones públicas de mercado (Binance y OKX):</strong> si agregas criptoactivos o consultas la tasa USDT/COP, solo se envían símbolos públicos (como BTC, ETH o USDT), nunca datos personales ni saldos.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          4. Conservación, exportación y eliminación permanente de tu cuenta
        </h2>
        <p>
          Conservamos tus datos únicamente mientras mantengas tu cuenta activa en Kaudal. En cualquier momento puedes:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Exportar tu información:</strong> descarga una copia completa en formato JSON o CSV desde la opción de respaldo e importación dentro de la aplicación.
          </li>
          <li>
            <strong>Eliminar tu cuenta permanentemente:</strong> entra a{' '}
            <strong>Perfil → Seguridad → Eliminar cuenta permanentemente</strong>. Al confirmar tu identidad con Google, Kaudal borra de forma inmediata e irreversible todos tus registros en la nube (cuentas, movimientos, categorías, deudas y abonos, presupuestos, metas, gastos fijos, cuentas por cobrar, reglas, historial y perfil), limpia los datos locales guardados en ese dispositivo (capturas locales, caché y PIN) y elimina tu registro de acceso en Firebase Authentication.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          5. Seguridad y menores de edad
        </h2>
        <p>
          Todas las comunicaciones entre la aplicación y los servidores utilizan cifrado en tránsito (HTTPS/TLS) y tokens de autenticación verificados en el servidor. Kaudal está orientado a personas mayores de 18 años o con capacidad legal para gestionar sus finanzas personales y no recopila deliberadamente información de menores de edad.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          6. Cambios a esta política y contacto
        </h2>
        <p>
          Podemos actualizar esta Política de Privacidad cuando incorporemos nuevas funciones o ajustes normativos. La fecha de vigencia siempre aparecerá en la parte superior de esta página. Si tienes dudas sobre el tratamiento de tus datos o necesitas asistencia con tu cuenta, puedes escribirnos a{' '}
          <a
            href="mailto:soporte@kaudal.app"
            className="text-[#1B4D3E] font-medium underline underline-offset-2"
          >
            soporte@kaudal.app
          </a>
          .
        </p>
      </section>
    </div>
  );
}

function TermsOfServiceBody() {
  return (
    <div className="space-y-7 text-sm text-[#3F3A34] leading-relaxed">
      <p>
        Bienvenido a <strong>Kaudal</strong>. Al crear una cuenta o utilizar nuestra aplicación web o móvil aceptas estos Términos y Condiciones de Uso. Te recomendamos leerlos con atención.
      </p>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          1. Propósito de la aplicación
        </h2>
        <p>
          Kaudal es una herramienta de registro, organización y análisis personal de ingresos, gastos, cuentas, inversiones, deudas, presupuestos y metas financieras. Kaudal no es una entidad financiera, banco, corredor de bolsa ni proveedor de servicios de pago, y no custodia dinero real ni ejecuta transacciones bancarias en tu nombre.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          2. Aviso sobre información financiera, tributaria e IA
        </h2>
        <p>
          Los indicadores, proyecciones, referencias tributarias de Colombia (como umbrales en UVT o cálculos estimados de 4×1000), resúmenes de noticias y respuestas del Analista financiero IA tienen fines exclusivamente informativos y educativos. <strong>No constituyen asesoría financiera, de inversión, legal ni contable.</strong> Antes de tomar decisiones fiscales o de inversión, consulta con un contador público o asesor certificado.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          3. Tu cuenta y responsabilidad sobre los datos
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            El acceso se realiza mediante tu cuenta de Google. Eres responsable de mantener la confidencialidad de tu dispositivo, tu sesión de Google y tu PIN local si decides activarlo.
          </li>
          <li>
            La precisión de los balances, reportes y alertas depende de la información que tú registras o validas después de usar el lector de capturas, dictado por voz o importación de archivos.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          4. Cotizaciones de mercado y servicios externos
        </h2>
        <p>
          Las tasas de cambio (USD/COP, EUR/COP, USDT/COP) y precios de criptoactivos mostrados en Kaudal provienen de fuentes públicas de referencia y pueden presentar retrasos, interrupciones o diferencias frente a las tasas aplicadas por tu banco o exchange.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          5. Propiedad de tus datos y cierre de cuenta
        </h2>
        <p>
          Conservas en todo momento la titularidad sobre los datos financieros que registras en Kaudal. Puedes exportar tu información o eliminar tu cuenta y todos tus datos de manera permanente directamente desde <strong>Perfil → Seguridad</strong>.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          6. Uso aceptable y disponibilidad
        </h2>
        <p>
          Te comprometes a utilizar Kaudal de forma lícita, sin intentar vulnerar controles de seguridad, saturar las interfaces de programación ni acceder a datos de terceros. Trabajamos para mantener la aplicación disponible y segura, pero el servicio se ofrece «tal cual» y puede experimentar mantenimientos o interrupciones ajenas a nuestro control.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
          7. Modificaciones y contacto
        </h2>
        <p>
          Podemos actualizar estos Términos cuando evolucionen las funcionalidades de Kaudal. El uso continuo de la aplicación tras la publicación de cambios implica su aceptación. Para consultas relacionadas con estos términos, escríbenos a{' '}
          <a
            href="mailto:soporte@kaudal.app"
            className="text-[#1B4D3E] font-medium underline underline-offset-2"
          >
            soporte@kaudal.app
          </a>
          .
        </p>
      </section>
    </div>
  );
}
