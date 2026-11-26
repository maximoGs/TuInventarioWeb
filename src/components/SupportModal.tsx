import React, { useState } from 'react';
import {
  Check,
  Copy,
  Heart,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X
} from 'lucide-react';

interface SupportModalProps {
  isOpen: boolean;
  productCount: number;
  movementCount: number;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const DONATION_ALIAS = 'el.mistico';

export const SupportModal: React.FC<SupportModalProps> = ({
  isOpen,
  productCount,
  movementCount,
  onClose,
  onNotify
}) => {
  const [copiedAlias, setCopiedAlias] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!isOpen) return null;

  const handleCopyAlias = async () => {
    try {
      await navigator.clipboard.writeText(DONATION_ALIAS);
      setCopiedAlias(true);
      onNotify(`Alias "${DONATION_ALIAS}" copiado al portapapeles.`);
      setTimeout(() => setCopiedAlias(false), 2800);
    } catch {
      onNotify(`Alias para donaciones: ${DONATION_ALIAS}`);
    }
  };

  const shareUrl = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
  const shareMessage =
    'Estoy usando TuInventarioWeb para controlar stock, pistolas de código de barras e impresoras térmicas directo desde el navegador, gratis, sin cuentas y 100% privado en un archivo JSON:';

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(`${shareMessage} ${shareUrl}`);
      setCopiedLink(true);
      onNotify('Enlace y recomendación copiados para compartir.');
      setTimeout(() => setCopiedLink(false), 2800);
    } catch {
      // ignore
    }
  };

  const handleWhatsAppShare = () => {
    const encoded = encodeURIComponent(`${shareMessage} ${shareUrl}`);
    window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 my-auto overflow-hidden">
        {/* Cabecera sobria e inspiradora */}
        <div className="relative border-b border-slate-200 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 px-6 py-6 text-white dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-indigo-200 mb-3">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            Tecnología Libre y Accesible para Todos
          </div>

          <h2 className="text-xl font-extrabold tracking-tight">
            Impulsa nuevas herramientas abiertas
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            TuInventarioWeb nace con una directiva simple: crear soluciones profesionales, rápidas y blindadas que cualquier comercio o emprendedor pueda usar gratis desde su navegador, sin alquileres mensuales ni depender de terceros.
          </p>
        </div>

        <div className="p-6 space-y-5">
          {/* Métricas reales locales de impacto */}
          <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-center dark:border-slate-800 dark:bg-slate-800/50">
            <div>
              <div className="font-mono text-lg font-black text-slate-900 dark:text-white">
                {productCount}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Artículos tuyos
              </div>
            </div>
            <div className="border-x border-slate-200 dark:border-slate-700">
              <div className="font-mono text-lg font-black text-slate-900 dark:text-white">
                {movementCount}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Operaciones
              </div>
            </div>
            <div>
              <div className="font-mono text-lg font-black text-emerald-600 dark:text-emerald-400">
                100% Libre
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Sin suscripción
              </div>
            </div>
          </div>

          {/* Bloque Principal de Donación Voluntaria al Alias el.mistico */}
          <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/50 p-5 dark:border-indigo-900/70 dark:bg-indigo-950/30">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              <Heart className="h-4 w-4 fill-rose-500 text-rose-500" />
              Apoyo Voluntario al Creador
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              Si esta herramienta te ahorra tiempo, ordena tu stock o mejora tu trabajo diario, puedes colaborar con una donación voluntaria para financiar las próximas soluciones gratuitas de este ecosistema:
            </p>

            <div className="mt-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 rounded-xl border border-indigo-200 bg-white p-3 shadow-2xs dark:border-indigo-800 dark:bg-slate-900">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Alias de transferencia / billetera
                </div>
                <div className="font-mono text-lg font-black tracking-tight text-slate-900 select-all dark:text-white">
                  {DONATION_ALIAS}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyAlias}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-all ${
                  copiedAlias
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {copiedAlias ? (
                  <>
                    <Check className="h-4 w-4" />
                    ¡Alias copiado!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copiar alias el.mistico
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Multiplicador Orgánico: Compartir con otros comercios */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              También ayudas muchísimo compartiéndola con otro comercio o colega
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <Share2 className="h-4 w-4" />
                Recomendar por WhatsApp
              </button>

              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {copiedLink ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copiedLink ? '¡Enlace copiado!' : 'Copiar enlace de invitación'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-500" />
              Sin anuncios · Sin rastreo · Datos 100% en tu caché local
            </span>
            <button
              type="button"
              onClick={onClose}
              className="font-bold text-slate-700 hover:underline dark:text-slate-300"
            >
              Seguir trabajando
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
