import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Barcode,
  CheckCircle2,
  ClipboardCheck,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Trash2,
  Zap
} from 'lucide-react';
import {
  AppConfig,
  Category,
  MovementType,
  Product,
  ScannerOperationMode,
  StockMovement
} from '../types/inventory';
import { ScanMetrics } from '../lib/barcode';
import { formatMoney } from '../lib/thermalPrint';

export interface DraftScanLine {
  product: Product;
  quantity: number; // En modo 'audit' representa el stock físico contado real
}

interface ScannerWorkspaceProps {
  mode: ScannerOperationMode;
  onModeChange: (mode: ScannerOperationMode) => void;
  draftLines: DraftScanLine[];
  onDraftLinesChange: React.Dispatch<React.SetStateAction<DraftScanLine[]>>;
  products: Product[];
  categories: Category[];
  config: AppConfig;
  lastScanInfo: { code: string; status: 'ok' | 'new' | 'warn'; message: string; metrics?: ScanMetrics } | null;
  onProcessBarcode: (code: string) => void;
  onCommitMovement: (
    type: MovementType,
    lines: DraftScanLine[],
    reason: string,
    note: string,
    printAfterCommit: boolean
  ) => StockMovement | null;
  onOpenNewProductWithCode: (barcode: string) => void;
  onPrintSingleLabel: (product: Product) => void;
}

const REASONS_BY_MODE: Record<ScannerOperationMode, string[]> = {
  out: ['Venta / Mostrador', 'Despacho de pedido', 'Uso interno', 'Merma / Rotura'],
  in: ['Ingreso de proveedor', 'Reposición de stock', 'Devolución de cliente', 'Producción propia'],
  audit: ['Conteo físico de inventario', 'Auditoría de góndola', 'Ajuste por diferencia']
};

export const ScannerWorkspace: React.FC<ScannerWorkspaceProps> = ({
  mode,
  onModeChange,
  draftLines,
  onDraftLinesChange,
  products,
  categories,
  config,
  lastScanInfo,
  onProcessBarcode,
  onCommitMovement,
  onOpenNewProductWithCode,
  onPrintSingleLabel
}) => {
  const [manualInput, setManualInput] = useState('');
  const [reason, setReason] = useState(REASONS_BY_MODE[mode][0]);
  const [note, setNote] = useState('');
  const [auditedSpotlight, setAuditedSpotlight] = useState<Product | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setReason(REASONS_BY_MODE[mode][0]);
  }, [mode]);

  // Sincronizar referencias de productos en borrador si se editaron en el catálogo
  useEffect(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    onDraftLinesChange((prev) =>
      prev
        .map((line) => {
          const updated = prodMap.get(line.product.id);
          return updated ? { ...line, product: updated } : null;
        })
        .filter((x): x is DraftScanLine => x !== null)
    );
  }, [products, onDraftLinesChange]);

  // Atajos rápidos F2 (Confirmar) y F4 (Confirmar + Imprimir Ticket)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (draftLines.length === 0) return;
      if (e.key === 'F2') {
        e.preventDefault();
        handleConfirm(false);
      } else if (e.key === 'F4') {
        e.preventDefault();
        handleConfirm(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const quickSuggestions = useMemo(() => {
    const q = manualInput.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.barcode.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [manualInput, products]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualInput.trim();
    if (!clean) return;

    // Si coincide exacto con código o SKU, procesarlo como escaneo
    const exactMatch = products.find(
      (p) => p.barcode.toLowerCase() === clean.toLowerCase() || (p.sku && p.sku.toLowerCase() === clean.toLowerCase())
    );
    if (exactMatch) {
      onProcessBarcode(exactMatch.barcode);
      if (mode === 'audit') setAuditedSpotlight(exactMatch);
      setManualInput('');
      return;
    }

    // Si hay una única sugerencia por nombre, usarla; si parece un código de barras nuevo, enviarlo al procesador
    if (quickSuggestions.length === 1 && !/^\d{6,}$/.test(clean)) {
      onProcessBarcode(quickSuggestions[0].barcode);
      if (mode === 'audit') setAuditedSpotlight(quickSuggestions[0]);
      setManualInput('');
      return;
    }

    onProcessBarcode(clean);
    setManualInput('');
  };

  const updateLineQuantity = (productId: string, nextQty: number) => {
    const formatted = config.modules.enableFractionalStock
      ? Math.round(nextQty * 100) / 100
      : Math.round(nextQty);

    if (mode !== 'audit' && formatted <= 0) {
      onDraftLinesChange((prev) => prev.filter((l) => l.product.id !== productId));
      return;
    }

    onDraftLinesChange((prev) =>
      prev.map((l) =>
        l.product.id === productId ? { ...l, quantity: Math.max(0, formatted) } : l
      )
    );
  };

  const removeLine = (productId: string) => {
    onDraftLinesChange((prev) => prev.filter((l) => l.product.id !== productId));
  };

  const totals = useMemo(() => {
    let units = 0;
    let amount = 0;
    for (const line of draftLines) {
      if (mode === 'audit') {
        units += Math.abs(line.quantity - line.product.stock);
      } else {
        units += line.quantity;
        const unitVal = mode === 'in' && config.modules.enableCosts ? line.product.cost : line.product.price;
        amount += line.quantity * unitVal;
      }
    }
    return {
      itemsCount: draftLines.length,
      units: Math.round(units * 100) / 100,
      amount
    };
  }, [draftLines, mode, config.modules.enableCosts]);

  const handleConfirm = (printReceipt: boolean) => {
    if (draftLines.length === 0) return;
    const movType: MovementType = mode === 'out' ? 'out' : mode === 'in' ? 'in' : 'adjust';
    const created = onCommitMovement(movType, draftLines, reason, note, printReceipt);
    if (created) {
      onDraftLinesChange([]);
      setNote('');
      setAuditedSpotlight(null);
      inputRef.current?.focus();
    }
  };

  const stepVal = config.modules.enableFractionalStock ? 0.5 : 1;

  return (
    <div className="space-y-5">
      {/* Selector Grande e Intuitivo de Modo de Operación */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onModeChange('out')}
          className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all ${
            mode === 'out'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              mode === 'out'
                ? 'bg-white/20 text-white'
                : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400'
            }`}
          >
            <ArrowUpRight className="h-6 w-6" />
          </div>
          <div>
            <div className="text-sm font-extrabold">Salida / Despacho</div>
            <div className={`text-xs ${mode === 'out' ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
              Escanea para descontar stock o vender
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onModeChange('in')}
          className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all ${
            mode === 'in'
              ? 'border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
              : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              mode === 'in'
                ? 'bg-white/20 text-white'
                : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400'
            }`}
          >
            <ArrowDownLeft className="h-6 w-6" />
          </div>
          <div>
            <div className="text-sm font-extrabold">Entrada de Mercadería</div>
            <div className={`text-xs ${mode === 'in' ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'}`}>
              Suma stock o crea códigos nuevos al vuelo
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onModeChange('audit')}
          className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all ${
            mode === 'audit'
              ? 'border-amber-500 bg-amber-500 text-white shadow-md shadow-amber-500/20'
              : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              mode === 'audit'
                ? 'bg-white/20 text-white'
                : 'bg-amber-50 text-amber-600 dark:bg-amber-950/70 dark:text-amber-400'
            }`}
          >
            <ClipboardCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="text-sm font-extrabold">Consulta / Conteo Físico</div>
            <div className={`text-xs ${mode === 'audit' ? 'text-amber-50' : 'text-slate-500 dark:text-slate-400'}`}>
              Verificador de precio/stock y ajuste real
            </div>
          </div>
        </button>
      </div>

      {/* Barra Principal de Escaneo y Búsqueda Instantánea */}
      <div className="relative rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Barcode className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-indigo-600 dark:text-indigo-400" />
            <input
              ref={inputRef}
              type="text"
              data-scanner-input="true"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Dispara tu pistola en cualquier momento o escribe código / nombre del producto..."
              className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 py-3 pl-12 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-white dark:focus:border-indigo-500"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <Search className="h-4 w-4" />
            Agregar / Buscar
          </button>
        </form>

        {/* Sugerencias rápidas al escribir manualmente */}
        {quickSuggestions.length > 0 && (
          <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-lg dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-800">
            {quickSuggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onProcessBarcode(item.barcode);
                  if (mode === 'audit') setAuditedSpotlight(item);
                  setManualInput('');
                  inputRef.current?.focus();
                }}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-indigo-50/70 dark:hover:bg-slate-700/60"
              >
                <div>
                  <span className="font-semibold text-sm text-slate-900 dark:text-white">{item.name}</span>
                  <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    [{item.barcode}]
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <span
                    className={`rounded-md px-2 py-0.5 ${
                      item.stock <= 0
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        : item.stock <= item.minStock
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    }`}
                  >
                    Stock: {item.stock} {item.unit}
                  </span>
                  {config.modules.enablePrices && (
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {formatMoney(item.price, config)}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Indicador de Último Escaneo en Vivo */}
        {lastScanInfo && (
          <div
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold ${
              lastScanInfo.status === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900'
                : lastScanInfo.status === 'new'
                  ? 'bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-900'
                  : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 shrink-0" />
              <span>{lastScanInfo.message}</span>
            </div>
            <div className="flex items-center gap-2">
              {lastScanInfo.metrics && (
                <span className="font-mono text-[11px] opacity-80">
                  Pistola: {lastScanInfo.metrics.avgInterKeyMs} ms/tecla
                </span>
              )}
              {lastScanInfo.status === 'new' && (
                <button
                  type="button"
                  onClick={() => onOpenNewProductWithCode(lastScanInfo.code)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  <PackagePlus className="h-3.5 w-3.5" />
                  Crear con este código
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Visor Gigante de Consulta Rápida cuando está en modo Consulta/Conteo */}
      {mode === 'audit' && auditedSpotlight && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/50 p-5 dark:border-amber-800/70 dark:bg-amber-950/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Verificador Instantáneo · {categoryMap.get(auditedSpotlight.categoryId)?.name || 'General'}
              </span>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-0.5">
                {auditedSpotlight.name}
              </h3>
              <p className="font-mono text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                Código: <strong>{auditedSpotlight.barcode}</strong>
                {auditedSpotlight.sku ? ` · SKU: ${auditedSpotlight.sku}` : ''}
                {auditedSpotlight.location ? ` · Ubicación: ${auditedSpotlight.location}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-5">
              <div className="text-right">
                <div className="text-xs font-semibold uppercase text-slate-500">En Sistema</div>
                <div className="font-mono text-3xl font-black text-slate-900 dark:text-white">
                  {auditedSpotlight.stock} <span className="text-base font-bold">{auditedSpotlight.unit}</span>
                </div>
              </div>
              {config.modules.enablePrices && (
                <div className="border-l border-amber-300 pl-5 text-right dark:border-amber-800">
                  <div className="text-xs font-semibold uppercase text-slate-500">Precio</div>
                  <div className="font-mono text-3xl font-black text-emerald-700 dark:text-emerald-400">
                    {formatMoney(auditedSpotlight.price, config)}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => onPrintSingleLabel(auditedSpotlight)}
                title="Imprimir etiqueta térmica"
                className="rounded-xl border border-amber-300 bg-white p-3 text-slate-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <Printer className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grilla Principal: Lista de Artículos Escaneados + Panel de Cierre */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {mode === 'out'
                ? 'Lista de Salida / Despacho Actual'
                : mode === 'in'
                  ? 'Mercadería a Ingresar al Stock'
                  : 'Artículos en Conteo / Ajuste'}
            </h3>
            {draftLines.length > 0 && (
              <button
                type="button"
                onClick={() => onDraftLinesChange([])}
                className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
              >
                Vaciar lista
              </button>
            )}
          </div>

          {draftLines.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 mb-3">
                <Barcode className="h-7 w-7" />
              </div>
              <p className="text-base font-bold text-slate-700 dark:text-slate-200">
                Listo para escanear códigos de barras
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Apunta tu pistola lectora hacia cualquier producto sin necesidad de hacer clic en ningún lado, o búscalo por nombre arriba. Si disparas el mismo código varias veces, se suma automáticamente.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {draftLines.map(({ product, quantity }) => {
                const resultingStock =
                  mode === 'out'
                    ? product.stock - quantity
                    : mode === 'in'
                      ? product.stock + quantity
                      : quantity;
                const diff = resultingStock - product.stock;
                const stockInsufficient = mode === 'out' && resultingStock < 0;

                return (
                  <div
                    key={product.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {product.name}
                        </span>
                        {stockInsufficient && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                            <AlertTriangle className="h-3 w-3" />
                            Supera stock disponible ({product.stock})
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{product.barcode}</span>
                        <span>·</span>
                        <span>
                          Stock: <strong>{product.stock}</strong> →{' '}
                          <strong
                            className={
                              resultingStock < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : resultingStock <= product.minStock
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {Math.round(resultingStock * 100) / 100} {product.unit}
                          </strong>
                          {mode === 'audit' && (
                            <span className="ml-1 font-mono">
                              ({diff >= 0 ? `+${diff}` : diff})
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3">
                      {/* Controles rápidos de cantidad */}
                      <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => updateLineQuantity(product.id, quantity - stepVal)}
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:shadow-2xs dark:text-slate-300 dark:hover:bg-slate-700"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          step={config.modules.enableFractionalStock ? '0.01' : '1'}
                          min="0"
                          value={quantity}
                          onChange={(e) => updateLineQuantity(product.id, Number(e.target.value))}
                          title={mode === 'audit' ? 'Stock físico real contado' : 'Cantidad'}
                          className="w-16 bg-transparent text-center font-mono text-sm font-bold text-slate-900 focus:outline-none dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => updateLineQuantity(product.id, quantity + stepVal)}
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:shadow-2xs dark:text-slate-300 dark:hover:bg-slate-700"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {config.modules.enablePrices && mode === 'out' && (
                        <div className="w-24 text-right font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {formatMoney(quantity * product.price, config)}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => removeLine(product.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Panel Lateral de Resumen y Confirmación con 1 Clic */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Cierre de Operación
            </h3>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Motivo / Concepto
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {REASONS_BY_MODE[mode].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Nota o Referencia (Opcional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej: Factura #1042 / Cliente / Remito..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="rounded-xl bg-slate-50 p-4 space-y-2 dark:bg-slate-800/60">
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                <span>Artículos distintos</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{totals.itemsCount}</span>
              </div>
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                <span>{mode === 'audit' ? 'Diferencia neta unidades' : 'Total unidades'}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{totals.units}</span>
              </div>
              {config.modules.enablePrices && mode === 'out' && (
                <div className="flex justify-between items-baseline border-t border-slate-200 pt-2.5 dark:border-slate-700">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">Total</span>
                  <span className="font-mono text-2xl font-black text-indigo-600 dark:text-indigo-400">
                    {formatMoney(totals.amount, config)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={draftLines.length === 0}
              onClick={() => handleConfirm(false)}
              className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                mode === 'in'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : mode === 'audit'
                    ? 'bg-amber-500 hover:bg-amber-600'
                    : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              {mode === 'out'
                ? 'Confirmar Salida (F2)'
                : mode === 'in'
                  ? 'Confirmar Entrada (F2)'
                  : 'Aplicar Ajuste de Stock (F2)'}
            </button>

            <button
              type="button"
              disabled={draftLines.length === 0}
              onClick={() => handleConfirm(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Printer className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Confirmar + Imprimir Ticket (F4)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
