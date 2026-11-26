import React, { useEffect, useState } from 'react';
import { Printer, RefreshCw, Sparkles, X } from 'lucide-react';
import { AppConfig, BarcodeFormatType, Category, Product } from '../types/inventory';
import {
  generateInternalCode128,
  generateInternalEan13,
  isValidEan13
} from '../lib/barcode';
import { generateId } from '../lib/presets';
import { BarcodeSvg } from './BarcodeSvg';

interface ProductModalProps {
  isOpen: boolean;
  initialProduct?: Product | null;
  prefilledBarcode?: string;
  categories: Category[];
  config: AppConfig;
  existingProducts: Product[];
  isOperatorLocked: boolean;
  onClose: () => void;
  onSave: (product: Product, printLabelAfterSave: boolean) => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  initialProduct,
  prefilledBarcode,
  categories,
  config,
  existingProducts,
  isOperatorLocked,
  onClose,
  onSave
}) => {
  const [barcode, setBarcode] = useState('');
  const [barcodeFormat, setBarcodeFormat] = useState<BarcodeFormatType | undefined>(undefined);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('0');
  const [unit, setUnit] = useState('u.');
  const [price, setPrice] = useState('0');
  const [cost, setCost] = useState('0');
  const [location, setLocation] = useState('');
  const [customValues, setCustomValues] = useState<Record<string, string | number | boolean>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (initialProduct) {
      setBarcode(initialProduct.barcode);
      setBarcodeFormat(initialProduct.barcodeFormat);
      setSku(initialProduct.sku);
      setName(initialProduct.name);
      setCategoryId(initialProduct.categoryId || categories[0]?.id || 'cat_general');
      setStock(String(initialProduct.stock));
      setMinStock(String(initialProduct.minStock));
      setUnit(initialProduct.unit || config.units[0] || 'u.');
      setPrice(String(initialProduct.price));
      setCost(String(initialProduct.cost));
      setLocation(initialProduct.location || '');
      setCustomValues({ ...initialProduct.customValues });
    } else {
      const existingCodes = new Set(existingProducts.map((p) => p.barcode.toLowerCase()));
      const startCode =
        prefilledBarcode?.trim() ||
        (config.scanner.defaultBarcodeFormat === 'EAN13'
          ? generateInternalEan13(existingCodes)
          : generateInternalCode128(existingCodes));
      setBarcode(startCode);
      setBarcodeFormat(isValidEan13(startCode) ? 'EAN13' : 'CODE128');
      setSku('');
      setName('');
      setCategoryId(categories[0]?.id || 'cat_general');
      setStock(prefilledBarcode ? '1' : '0');
      setMinStock('5');
      setUnit(config.units[0] || 'u.');
      setPrice('0');
      setCost('0');
      setLocation('');
      const defaultCustom: Record<string, string | number | boolean> = {};
      for (const cf of config.customFields) {
        if (cf.type === 'boolean') defaultCustom[cf.key] = false;
        else if (cf.type === 'select' && cf.options?.length) defaultCustom[cf.key] = cf.options[0];
        else defaultCustom[cf.key] = '';
      }
      setCustomValues(defaultCustom);
    }
  }, [isOpen, initialProduct, prefilledBarcode, categories, config, existingProducts]);

  if (!isOpen) return null;

  const existingCodeSet = new Set(
    existingProducts
      .filter((p) => p.id !== initialProduct?.id)
      .map((p) => p.barcode.trim().toLowerCase())
  );

  const handleGenerateEan13 = () => {
    const code = generateInternalEan13(existingCodeSet);
    setBarcode(code);
    setBarcodeFormat('EAN13');
  };

  const handleGenerateCode128 = () => {
    const prefix = name.trim().slice(0, 3) || 'ART';
    const code = generateInternalCode128(existingCodeSet, prefix);
    setBarcode(code);
    setBarcodeFormat('CODE128');
  };

  const handleSubmit = (printAfter = false) => {
    const cleanBarcode = barcode.trim();
    const cleanName = name.trim();

    if (!cleanName) {
      setError('Escribe el nombre del producto para poder identificarlo.');
      return;
    }
    if (!cleanBarcode) {
      setError('El producto necesita un código de barras (puedes escanearlo o generarlo con 1 clic).');
      return;
    }
    if (existingCodeSet.has(cleanBarcode.toLowerCase())) {
      setError(`Ya existe otro producto con el código "${cleanBarcode}".`);
      return;
    }

    const parsedStock = Number(stock) || 0;
    const parsedMin = Math.max(0, Number(minStock) || 0);
    const parsedPrice = Math.max(0, Number(price) || 0);
    const parsedCost = Math.max(0, Number(cost) || 0);
    const now = new Date().toISOString();

    const saved: Product = {
      id: initialProduct?.id || generateId('prod'),
      barcode: cleanBarcode,
      barcodeFormat: isValidEan13(cleanBarcode) ? 'EAN13' : barcodeFormat || 'CODE128',
      sku: sku.trim(),
      name: cleanName,
      categoryId: categoryId || categories[0]?.id || 'cat_general',
      stock: config.modules.enableFractionalStock ? parsedStock : Math.round(parsedStock),
      minStock: config.modules.enableFractionalStock ? parsedMin : Math.round(parsedMin),
      unit: unit || 'u.',
      price: parsedPrice,
      cost: parsedCost,
      location: location.trim(),
      active: true,
      customValues,
      createdAt: initialProduct?.createdAt || now,
      updatedAt: now
    };

    onSave(saved, printAfter);
  };

  const stepAttr = config.modules.enableFractionalStock ? '0.01' : '1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 my-auto">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {initialProduct
                ? 'Editar Producto'
                : prefilledBarcode
                  ? 'Código Nuevo Escaneado — Alta Rápida'
                  : 'Nuevo Producto'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {prefilledBarcode
                ? `Se detectó el código "${prefilledBarcode}". Completa el nombre y queda listo.`
                : 'Escanea con la pistola o genera un código interno listo para imprimir.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(false);
          }}
          className="p-6 space-y-5 max-h-[80vh] overflow-y-auto"
        >
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Nombre primero cuando viene pre-escaneado para fluidez inmediata */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Nombre del Producto *
              </label>
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Gaseosa Cola 1.5L / Tornillo Hexagonal 8mm"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Categoría
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Código de Barras + Generadores + Vista Previa */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-5 items-center">
              <div className="sm:col-span-3 space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Código de Barras *
                </label>
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Dispara la pistola aquí o escribe..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleGenerateEan13}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                    Generar EAN-13
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateCode128}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-sky-500" />
                    Generar CODE-128
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2 flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-2 shadow-2xs">
                <BarcodeSvg value={barcode || '000000'} format={barcodeFormat} height={36} width={1.4} fontSize={11} />
              </div>
            </div>
          </div>

          {/* Stock, Mínimo y Unidad */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Stock Actual
              </label>
              <input
                type="number"
                step={stepAttr}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Alerta Mínimo
              </label>
              <input
                type="number"
                step={stepAttr}
                min="0"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Unidad
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {config.units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                SKU / Código Int.
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          {/* Precios, Costos y Ubicación según módulos activos */}
          {(config.modules.enablePrices || config.modules.enableCosts || config.modules.enableLocations) && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {config.modules.enablePrices && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Precio Venta ({config.business.currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold text-emerald-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-400"
                  />
                </div>
              )}

              {config.modules.enableCosts && !isOperatorLocked && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Costo Unitario ({config.business.currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

              {config.modules.enableLocations && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Ubicación / Estante
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Ej: Góndola B2 / Rack 4"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}
            </div>
          )}

          {/* Campos Personalizados Dinámicos */}
          {config.customFields.length > 0 && (
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="mb-3 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Campos Personalizados de tu Negocio
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {config.customFields.map((cf) => {
                  const val = customValues[cf.key];
                  return (
                    <div key={cf.id}>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {cf.label}
                      </label>
                      {cf.type === 'select' ? (
                        <select
                          value={String(val ?? '')}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [cf.key]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          <option value="">— Seleccionar —</option>
                          {(cf.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : cf.type === 'boolean' ? (
                        <label className="inline-flex items-center gap-2 pt-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) =>
                              setCustomValues((prev) => ({ ...prev, [cf.key]: e.target.checked }))
                            }
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="text-sm text-slate-700 dark:text-slate-300">Sí / Activo</span>
                        </label>
                      ) : (
                        <input
                          type={cf.type === 'number' ? 'number' : cf.type === 'date' ? 'date' : 'text'}
                          value={String(val ?? '')}
                          onChange={(e) =>
                            setCustomValues((prev) => ({
                              ...prev,
                              [cf.key]: cf.type === 'number' ? Number(e.target.value) : e.target.value
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/50"
            >
              <Printer className="h-4 w-4" />
              Guardar e Imprimir Etiqueta
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              Guardar Producto
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
