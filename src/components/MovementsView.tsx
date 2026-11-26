import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardCheck,
  History,
  Printer,
  RotateCcw,
  Search,
  Usb
} from 'lucide-react';
import { AppConfig, StockMovement } from '../types/inventory';
import {
  formatMoney,
  printEscPosTicketViaSerial,
  printThermalTicket,
  supportsWebSerialEscPos
} from '../lib/thermalPrint';

interface MovementsViewProps {
  movements: StockMovement[];
  config: AppConfig;
  isOperatorLocked: boolean;
  onRevertMovement: (movement: StockMovement) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export const MovementsView: React.FC<MovementsViewProps> = ({
  movements,
  config,
  isOperatorLocked,
  onRevertMovement,
  onNotify
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'in' | 'out' | 'adjust'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (!q) return true;
      if (
        m.folio.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        (m.note && m.note.toLowerCase().includes(q))
      ) {
        return true;
      }
      return m.items.some(
        (it) => it.productName.toLowerCase().includes(q) || it.barcode.toLowerCase().includes(q)
      );
    });
  }, [movements, search, typeFilter]);

  const handleSerialPrint = async (m: StockMovement) => {
    try {
      await printEscPosTicketViaSerial(m, config);
      onNotify(`Ticket ${m.folio} enviado por puerto directo ESC/POS.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo imprimir por puerto directo.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por folio (MOV-...), producto, código de barras o nota..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'out', label: 'Salidas / Ventas' },
                { id: 'in', label: 'Entradas' },
                { id: 'adjust', label: 'Ajustes' }
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  typeFilter === t.id
                    ? 'bg-slate-900 text-white dark:bg-indigo-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <History className="mx-auto h-10 w-10 text-slate-400 mb-3" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
            Aún no hay movimientos registrados
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Cada entrada, salida o conteo realizado quedará guardado en tu Kardex auditable dentro del archivo JSON.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => {
            const isOut = m.type === 'out';
            const isIn = m.type === 'in';
            return (
              <div
                key={m.id}
                className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-xs transition-opacity dark:bg-slate-900 ${
                  m.reverted
                    ? 'border-slate-200 opacity-60 dark:border-slate-800'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isOut
                          ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400'
                          : isIn
                            ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
                            : 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
                      }`}
                    >
                      {isOut ? (
                        <ArrowUpRight className="h-5 w-5" />
                      ) : isIn ? (
                        <ArrowDownLeft className="h-5 w-5" />
                      ) : (
                        <ClipboardCheck className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-black text-slate-900 dark:text-white">
                          {m.folio}
                        </span>
                        <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                          · {m.reason}
                        </span>
                        {m.reverted && (
                          <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold uppercase text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                            Revertido
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {new Date(m.createdAt).toLocaleString('es-AR')}
                        {m.note ? ` · Nota: "${m.note}"` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {config.modules.enablePrices && isOut && (
                      <span className="mr-2 font-mono text-base font-black text-slate-900 dark:text-white">
                        {formatMoney(m.totalAmount, config)}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => printThermalTicket(m, config)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Printer className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      Ticket Térmico
                    </button>

                    {supportsWebSerialEscPos() && (
                      <button
                        type="button"
                        onClick={() => handleSerialPrint(m)}
                        title="Impresión directa ESC/POS vía USB/Serial"
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <Usb className="h-3.5 w-3.5" />
                        ESC/POS
                      </button>
                    )}

                    {!m.reverted && !isOperatorLocked && (
                      <button
                        type="button"
                        onClick={() => onRevertMovement(m)}
                        title="Anular y restaurar el stock de este movimiento"
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Revertir
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {m.items.map((it, idx) => (
                    <div
                      key={`${m.id}_${idx}`}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/50"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {it.productName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {it.barcode} · Stock: {it.previousStock} → {it.newStock}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono font-black ${
                          it.delta > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : it.delta < 0
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {it.delta > 0 ? `+${it.delta}` : it.delta} {it.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
