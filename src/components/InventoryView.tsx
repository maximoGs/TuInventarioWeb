import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Edit3,
  LayoutGrid,
  List,
  Minus,
  Package,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Tag,
  Trash2
} from 'lucide-react';
import { AppConfig, Category, Product } from '../types/inventory';
import { formatMoney } from '../lib/thermalPrint';
import { BarcodeSvg } from './BarcodeSvg';

interface InventoryViewProps {
  products: Product[];
  categories: Category[];
  config: AppConfig;
  isOperatorLocked: boolean;
  onNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDuplicateProduct: (product: Product) => void;
  onDeleteProduct: (product: Product) => void;
  onQuickDeltaStock: (product: Product, delta: number) => void;
  onPrintSingleLabel: (product: Product) => void;
  onSendBatchToLabelCenter: (products: Product[]) => void;
}

type StockFilter = 'all' | 'low' | 'out';

const COLOR_BADGES: Record<string, string> = {
  indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  sky: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
};

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  categories,
  config,
  isOperatorLocked,
  onNewProduct,
  onEditProduct,
  onDuplicateProduct,
  onDeleteProduct,
  onQuickDeltaStock,
  onPrintSingleLabel,
  onSendBatchToLabelCenter
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>(config.ui.defaultView || 'table');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const visibleCustomFields = useMemo(
    () => config.customFields.filter((cf) => cf.showInTable),
    [config.customFields]
  );

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let lowCount = 0;
    let outCount = 0;
    let totalSaleValue = 0;
    let totalCostValue = 0;

    for (const p of products) {
      totalUnits += Math.max(0, p.stock);
      if (p.stock <= 0) outCount++;
      else if (p.stock <= p.minStock) lowCount++;
      totalSaleValue += Math.max(0, p.stock) * p.price;
      totalCostValue += Math.max(0, p.stock) * p.cost;
    }
    return {
      totalItems: products.length,
      totalUnits: Math.round(totalUnits * 100) / 100,
      lowCount,
      outCount,
      totalSaleValue,
      totalCostValue
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (stockFilter === 'out' && p.stock > 0) return false;
      if (stockFilter === 'low' && (p.stock <= 0 || p.stock > p.minStock)) return false;

      if (!q) return true;
      const inCore =
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q);
      if (inCore) return true;

      return Object.values(p.customValues).some((v) =>
        String(v ?? '')
          .toLowerCase()
          .includes(q)
      );
    });
  }, [products, search, categoryFilter, stockFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    if (selectedIds.size === filteredProducts.length && filteredProducts.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
    }
  };

  const selectedProducts = products.filter((p) => selectedIds.has(p.id));

  return (
    <div className="space-y-5">
      {/* Tarjetas de Resumen Clicables */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setStockFilter('all')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            stockFilter === 'all'
              ? 'border-indigo-500 bg-white ring-2 ring-indigo-500/15 dark:bg-slate-900'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Artículos / Unidades
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-black text-slate-900 dark:text-white">
              {metrics.totalItems}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              ({metrics.totalUnits} u. totales)
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter(stockFilter === 'low' ? 'all' : 'low')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            stockFilter === 'low'
              ? 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-500/20 dark:bg-amber-950/30'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Stock Bajo (Reponer)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-black text-amber-600 dark:text-amber-400">
              {metrics.lowCount}
            </span>
            <span className="text-xs text-slate-500">clic para filtrar</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter(stockFilter === 'out' ? 'all' : 'out')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            stockFilter === 'out'
              ? 'border-rose-500 bg-rose-50/50 ring-2 ring-rose-500/20 dark:bg-rose-950/30'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            Sin Stock (Agotados)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-black text-rose-600 dark:text-rose-400">
              {metrics.outCount}
            </span>
            <span className="text-xs text-slate-500">clic para filtrar</span>
          </div>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {config.modules.enablePrices ? 'Valorización Stock' : 'Categorías Activas'}
          </div>
          <div className="mt-1 font-mono text-xl font-black text-emerald-700 dark:text-emerald-400 truncate">
            {config.modules.enablePrices
              ? formatMoney(metrics.totalSaleValue, config)
              : `${categories.length} rubros`}
          </div>
          {config.modules.enableCosts && !isOperatorLocked && config.modules.enablePrices && (
            <div className="text-[11px] font-mono text-slate-500">
              Costo: {formatMoney(metrics.totalCostValue, config)}
            </div>
          )}
        </div>
      </div>

      {/* Barra de Búsqueda, Categorías y Acciones */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, código de barras, SKU, ubicación o campo personalizado..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center gap-2">
            {selectedProducts.length > 0 && (
              <button
                type="button"
                onClick={() => onSendBatchToLabelCenter(selectedProducts)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                <Printer className="h-4 w-4" />
                Etiquetas ({selectedProducts.length})
              </button>
            )}

            <div className="inline-flex rounded-xl border border-slate-200 p-1 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Vista de tabla"
                className={`rounded-lg p-1.5 ${
                  viewMode === 'table'
                    ? 'bg-slate-900 text-white dark:bg-indigo-600'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Vista de tarjetas con código de barras"
                className={`rounded-lg p-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-slate-900 text-white dark:bg-indigo-600'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onNewProduct}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-indigo-700"
            >
              <PackagePlus className="h-4 w-4" />
              Nuevo Producto
            </button>
          </div>
        </div>

        {/* Chips de Categorías */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-colors ${
              categoryFilter === 'all'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Todas las categorías ({products.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(categoryFilter === cat.id ? 'all' : cat.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Tag className="h-3 w-3" />
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Listado Vacío */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <Package className="mx-auto h-10 w-10 text-slate-400 mb-3" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
            {products.length === 0
              ? 'Tu inventario está vacío'
              : 'Ningún producto coincide con los filtros actuales'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {products.length === 0
              ? 'Agrega tu primer artículo con el botón "Nuevo Producto" o simplemente dispara un código de barras con tu pistola.'
              : 'Prueba limpiando la búsqueda o cambiando el filtro de stock/categoría.'}
          </p>
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="py-3 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    checked={selectedIds.size === filteredProducts.length && filteredProducts.length > 0}
                    onChange={toggleSelectAllFiltered}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                </th>
                <th className="px-3 py-3">Producto / Código</th>
                <th className="px-3 py-3">Categoría</th>
                {config.modules.enableLocations && <th className="px-3 py-3">Ubicación</th>}
                {visibleCustomFields.map((cf) => (
                  <th key={cf.id} className="px-3 py-3">
                    {cf.label}
                  </th>
                ))}
                <th className="px-3 py-3 text-center">Stock Rápido</th>
                {config.modules.enablePrices && <th className="px-3 py-3 text-right">Precio</th>}
                <th className="py-3 pl-3 pr-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {filteredProducts.map((p) => {
                const cat = catMap.get(p.categoryId);
                const badgeClass = COLOR_BADGES[cat?.color || 'slate'] || COLOR_BADGES.slate;
                const isOut = p.stock <= 0;
                const isLow = !isOut && p.stock <= p.minStock;

                return (
                  <tr
                    key={p.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(p.id)}
                        onChange={() => toggleSelect(p.id)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-bold text-slate-900 dark:text-white">{p.name}</div>
                      <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                        <span>{p.barcode}</span>
                        {p.sku && <span>· SKU: {p.sku}</span>}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeClass}`}>
                        {cat?.name || 'General'}
                      </span>
                    </td>
                    {config.modules.enableLocations && (
                      <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {p.location || '—'}
                      </td>
                    )}
                    {visibleCustomFields.map((cf) => (
                      <td key={cf.id} className="px-3 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {cf.type === 'boolean'
                          ? p.customValues[cf.key]
                            ? 'Sí'
                            : 'No'
                          : String(p.customValues[cf.key] || '—')}
                      </td>
                    ))}
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onQuickDeltaStock(p, -1)}
                          title="Restar 1 unidad"
                          className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span
                          className={`min-w-20 text-center rounded-lg px-2.5 py-1 font-mono text-xs font-black ${
                            isOut
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              : isLow
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          }`}
                        >
                          {p.stock} {p.unit}
                          {isLow && <AlertTriangle className="inline ml-1 h-3 w-3" />}
                        </span>
                        <button
                          type="button"
                          onClick={() => onQuickDeltaStock(p, 1)}
                          title="Sumar 1 unidad"
                          className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    {config.modules.enablePrices && (
                      <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {formatMoney(p.price, config)}
                      </td>
                    )}
                    <td className="py-3 pl-3 pr-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onPrintSingleLabel(p)}
                          title="Imprimir etiqueta térmica de código de barras"
                          className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditProduct(p)}
                          title="Editar producto"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProduct(p)}
                          title="Duplicar variante (ej: otro talle/color)"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        {!isOperatorLocked && (
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(p)}
                            title="Eliminar producto"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Vista de Tarjetas con Código de Barras Escaneable Directamente en Pantalla */
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((p) => {
            const cat = catMap.get(p.categoryId);
            const isOut = p.stock <= 0;
            const isLow = !isOut && p.stock <= p.minStock;
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      {cat?.name || 'General'}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
                        isOut
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : isLow
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      }`}
                    >
                      {p.stock} {p.unit}
                    </span>
                  </div>
                  <h4 className="mt-1 font-bold text-base text-slate-900 dark:text-white">{p.name}</h4>
                  {p.location && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Ubicación: {p.location}</p>
                  )}

                  <div className="my-3 flex justify-center rounded-xl border border-slate-100 bg-white p-2">
                    <BarcodeSvg value={p.barcode} format={p.barcodeFormat} height={32} width={1.4} fontSize={11} />
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  {config.modules.enablePrices ? (
                    <span className="font-mono text-lg font-black text-slate-900 dark:text-white">
                      {formatMoney(p.price, config)}
                    </span>
                  ) : (
                    <span className="font-mono text-xs text-slate-400">{p.sku || p.barcode}</span>
                  )}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onPrintSingleLabel(p)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Etiqueta
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditProduct(p)}
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
