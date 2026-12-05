import { Component, type ErrorInfo, type ReactNode } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
  isDailyReadQuota: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
    isQuotaError: false,
    isDailyReadQuota: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'Ocurrió un error inesperado.';
    let readable = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string };
      if (parsed.error) {
        readable = parsed.error;
      }
    } catch {
      // Plain error message
    }

    const isQuotaError = readable.toLowerCase().includes('quota exceeded');
    const isDailyReadQuota = readable.includes(
      "Quota exceeded for quota metric 'Free daily read units per project (free tier database)'",
    );

    return {
      hasError: true,
      errorMessage: readable,
      isQuotaError,
      isDailyReadQuota,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      const upgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

      return (
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E5DFD5] rounded-xl p-8">
            <p className="text-xs font-medium text-[#6B645C] mb-2">
              Kaudal · Recuperación del sistema
            </p>
            <h1 className="font-editorial text-2xl font-medium text-[#1C1917] mb-3">
              No pudimos completar la sincronización
            </h1>
            {this.state.isQuotaError ? (
              <div className="space-y-3 text-sm text-[#6B645C] leading-relaxed mb-6">
                <p>
                  Se alcanzó el límite diario de cuota de lectura o escritura en Firestore. La cuota se restablece automáticamente al día siguiente.
                </p>
                {this.state.isDailyReadQuota && (
                  <p>
                    Puedes revisar o ampliar el plan directamente en la{' '}
                    <a
                      href={upgradeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#1B4D3E] underline underline-offset-2 font-medium"
                    >
                      consola de Firebase
                    </a>
                    .
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#6B645C] leading-relaxed mb-6">
                Ocurrió un problema de conexión o permisos con la base de datos en la nube. Tus registros guardados permanecen seguros.
              </p>
            )}
            <div className="bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg p-3 mb-6">
              <p className="text-xs num-tabular text-[#6B645C] break-words">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
