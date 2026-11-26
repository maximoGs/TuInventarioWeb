import React, { useRef } from 'react';
import { CheckCircle2, FileJson, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { WORKSPACE_PRESETS, WorkspacePresetInfo } from '../lib/presets';

interface WelcomeModalProps {
  isOpen: boolean;
  canDismiss: boolean;
  onClose: () => void;
  onSelectPreset: (presetId: WorkspacePresetInfo['id']) => void;
  onImportFile: (file: File) => void;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({
  isOpen,
  canDismiss,
  onClose,
  onSelectPreset,
  onImportFile
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-4xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-2xl dark:border-slate-800 dark:bg-slate-900 my-auto">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 mb-2">
              <ShieldCheck className="h-3.5 w-3.5" />
              100% Local en tu Navegador · Sin Servidores · Blindado en JSON
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Bienvenido a TuInventarioWeb
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Elige un formato inicial para adaptar el sistema en 1 clic o carga directamente tu archivo maestro <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs dark:bg-slate-800">.json</code>.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <Upload className="h-4 w-4" />
              Importar mi .JSON
            </button>
            {canDismiss && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cerrar
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WORKSPACE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-5 text-left transition-all hover:border-indigo-500 hover:bg-white hover:shadow-md dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-indigo-500 dark:hover:bg-slate-800"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100/80 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    <Sparkles className="h-3 w-3" />
                    {preset.badge}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                  {preset.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {preset.subtitle}
                </p>
              </div>

              <ul className="mt-4 space-y-1.5 border-t border-slate-200/80 pt-3 dark:border-slate-700/70">
                {preset.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    {h}
                  </li>
                ))}
              </ul>
            </button>
          ))}

          {/* Tarjeta informativa de privacidad y arquitectura */}
          <div className="flex flex-col justify-between rounded-2xl border border-dashed border-slate-300 bg-slate-50/40 p-5 dark:border-slate-700 dark:bg-slate-900/40">
            <div>
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 mb-3">
                <FileJson className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                ¿Cómo funciona el blindaje local?
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Tus datos nunca viajan a servidores externos: viven en la caché persistente de tu propio navegador y se exportan/importan en un único archivo <code className="font-mono font-semibold">.json</code> portable, auditable y opcionalmente cifrable.
              </p>
            </div>
            <p className="mt-4 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Herramienta libre sin suscripciones · Apoyo voluntario al alias{' '}
              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">el.mistico</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
