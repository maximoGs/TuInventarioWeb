import React, { useMemo, useState } from 'react';
import {
  Minus,
  Plus,
  Printer,
  Receipt,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Usb
} from 'lucide-react';
import {
  AppConfig,
  Product,
  StockMovement,
  ThermalLabelConfig,
  ThermalTicketConfig
} from '../types/inventory';
import {
  formatMoney,
  LabelPrintJobItem,
  printEscPosTicketViaSerial,
  printThermalLabels,
  printThermalTicket,
  supportsWebSerialEscPos
} from '../lib/thermalPrint';
import { BarcodeSvg } from './BarcodeSvg';

interface ThermalCenterViewProps {
  products: Product[];
  movements: StockMovement[];
  config: AppConfig;
  labelQueue: LabelPrintJobItem[];
  onLabelQueueChange: React.Dispatch<React.SetStateAction<LabelPrintJobItem[]>>;
  onUpdateThermalConfig: (
    nextLabel: ThermalLabelConfig,
    nextTicket: ThermalTicketConfig
  ) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const LABEL_PRESETS: Array<{ id: string; name: string; w: number; h: number }> = [
  { id: '50x25', name: '50 × 25 mm (Estándar Zebra / Xprinter)', w: 50, h: 25 },
  { id: '40x30', name: '40 × 30 mm (Etiqueta mediana)', w: 40, h: 30 },
  { id: '60x40', name: '60 × 40 mm (Góndola / Bulto)', w: 60, h: 40 },
  { id: '32x20', name: '32 × 20 mm (Joyería / Artículos chicos)', w: 32, h: 20 },
  { id: '58x40', name: '58 × 40 mm (Rollo ancho 58mm)', w: 58, h: 40 },
  { id: 'custom', name: 'Medida personalizada (mm × mm)', w: 50, h: 30 }
];

export const ThermalCenterView: React.FC<ThermalCenterViewProps> = ({
  products,
  movements,
  config,
  labelQueue,
  onLabelQueueChange,
  onUpdateThermalConfig,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<'labels' | 'tickets'>('labels');
  const [search, setSearch] = useState('');

  const labelCfg = config.thermal.label;
  const ticketCfg = config.thermal.ticket;

  const updateLabel = (patch: Partial<ThermalLabelConfig>) => {
    onUpdateThermalConfig({ ...labelCfg, ...patch }, ticketCfg);
  };

  const updateTicket = (patch: Partial<ThermalTicketConfig>) => {
    onUpdateThermalConfig(labelCfg, { ...ticketCfg, ...patch });
  };

  const matchingProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, search]);

  const addProductToQueue = (product: Product, copies = 1) => {
    onLabelQueueChange((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, copies: i.copies + copies } : i
        );
      }
      return [...prev, { product, copies: Math.max(1, copies) }];
    });
  };

  const loadAllPositiveStock = () => {
    const items: LabelPrintJobItem[] = products
      .filter((p) => p.stock > 0)
      .map((p) => ({
        product: p,
        copies: Math.max(1, Math.min(100, Math.round(p.stock)))
      }));
    onLabelQueueChange(items);
    onNotify(`Se cargaron ${items.length} productos con copias iguales a su stock actual.`, 'success');
  };

  const totalLabelsCount = useMemo(
    () => labelQueue.reduce((acc, i) => acc + i.copies, 0),
    [labelQueue]
  );

  const previewProduct: Product = labelQueue[0]?.product ||
    products[0] || {
      id: 'demo',
      barcode: '7790895000997',
      barcodeFormat: 'EAN13',
      sku: 'DEMO-01',
      name: 'Producto de Muestra',
      categoryId: 'cat_general',
      stock: 10,
      minStock: 2,
      unit: 'u.',
      price: 12.5,
      cost: 8,
      location: 'A1',
      active: true,
      customValues: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

  const sampleMovement: StockMovement = movements[0] || {
    id: 'demo_mov',
    folio: 'MOV-0001',
    type: 'out',
    reason: 'Ticket de Prueba Térmica',
    note: 'Calibración de impresora',
    createdAt: new Date().toISOString(),
    totalUnits: 3,
    totalAmount: previewProduct.price * 3,
    items: [
      {
        productId: previewProduct.id,
        barcode: previewProduct.barcode,
        productName: previewProduct.name,
        unit: previewProduct.unit,
        quantity: 3,
        delta: -3,
        previousStock: 10,
        newStock: 7,
        unitPrice: previewProduct.price,
        unitCost: previewProduct.cost,
        subtotal: previewProduct.price * 3
      }
    ]
  };

  const customFieldDef = labelCfg.customFieldKey
    ? config.customFields.find((f) => f.key === labelCfg.customFieldKey)
    : undefined;

  return (
    <div className="space-y-5">
      {/* Sub-navegación Etiquetas vs Tickets */}
      <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setSubTab('labels')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
            subTab === 'labels'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
          }`}
        >
          <Tag className="h-4 w-4" />
          Etiquetas de Código de Barras
        </button>
        <button
          type="button"
          onClick={() => setSubTab('tickets')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
            subTab === 'tickets'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
          }`}
        >
          <Receipt className="h-4 w-4" />
          Tickets y Remitos (58mm / 80mm)
        </button>
      </div>

      {subTab === 'labels' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Izquierda: Cola de Etiquetas a Imprimir */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Cola de Impresión de Etiquetas
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Agrega productos buscando o escaneando y define cuántas copias imprimir de cada uno.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadAllPositiveStock}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Cargar según stock actual
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar artículo para sumar a la cola de etiquetas..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Selección rápida */}
              {matchingProducts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {matchingProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToQueue(p, 1)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Plus className="h-3 w-3 text-indigo-600" />
                      {p.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Lista de cola */}
              {labelQueue.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500 dark:border-slate-700">
                  No hay etiquetas en cola. Haz clic en cualquiera de los productos de arriba o escanea con tu pistola.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {labelQueue.map(({ product, copies }) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {product.name}
                        </div>
                        <div className="font-mono text-xs text-slate-500">{product.barcode}</div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              onLabelQueueChange((prev) =>
                                prev.map((i) =>
                                  i.product.id === product.id
                                    ? { ...i, copies: Math.max(1, i.copies - 1) }
                                    : i
                                )
                              )
                            }
                            className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            max="500"
                            value={copies}
                            onChange={(e) =>
                              onLabelQueueChange((prev) =>
                                prev.map((i) =>
                                  i.product.id === product.id
                                    ? { ...i, copies: Math.max(1, Number(e.target.value) || 1) }
                                    : i
                                )
                              )
                            }
                            className="w-14 bg-transparent text-center font-mono text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onLabelQueueChange((prev) =>
                                prev.map((i) =>
                                  i.product.id === product.id ? { ...i, copies: i.copies + 1 } : i
                                )
                              )
                            }
                            className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onLabelQueueChange((prev) =>
                              prev.filter((i) => i.product.id !== product.id)
                            )
                          }
                          className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Total a imprimir: <strong className="text-slate-900 dark:text-white">{totalLabelsCount} etiquetas</strong>
                  {labelQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onLabelQueueChange([])}
                      className="ml-3 text-rose-600 hover:underline"
                    >
                      Limpiar cola
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={labelQueue.length === 0}
                  onClick={() => printThermalLabels(labelQueue, config)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
                >
                  <Printer className="h-4 w-4" />
                  Imprimir {totalLabelsCount || ''} Etiquetas Térmicas
                </button>
              </div>
            </div>
          </div>

          {/* Derecha: Configuración Milimétrica y Vista Previa en Escala */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Formato y Diseño de Etiqueta
              </h3>

              {/* Vista Previa Realista */}
              <div className="flex flex-col items-center justify-center rounded-2xl bg-slate-100 p-5 dark:bg-slate-950">
                <span className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Vista Previa ({labelCfg.widthMm} × {labelCfg.heightMm} mm · {labelCfg.columns} col.)
                </span>
                <div
                  style={{
                    width: `${Math.min(320, Math.max(150, labelCfg.widthMm * 4.2))}px`,
                    minHeight: `${Math.min(240, Math.max(95, labelCfg.heightMm * 4.2))}px`
                  }}
                  className="flex flex-col items-center justify-between rounded-md border border-slate-300 bg-white p-2.5 text-black shadow-md"
                >
                  {labelCfg.showBusinessName && (
                    <div className="w-full truncate text-center text-[9px] font-bold uppercase tracking-wider">
                      {config.business.name}
                    </div>
                  )}
                  {labelCfg.showProductName && (
                    <div className="w-full text-center text-xs font-extrabold leading-tight line-clamp-2">
                      {previewProduct.name}
                    </div>
                  )}
                  {(labelCfg.showSku || customFieldDef) && (
                    <div className="w-full truncate text-center text-[10px] font-semibold text-slate-700">
                      {[
                        labelCfg.showSku && previewProduct.sku ? `SKU: ${previewProduct.sku}` : '',
                        customFieldDef
                          ? `${customFieldDef.label}: ${previewProduct.customValues[customFieldDef.key] ?? 'Muestra'}`
                          : ''
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                  <div className="my-1 flex w-full justify-center overflow-hidden">
                    <BarcodeSvg
                      value={previewProduct.barcode}
                      format={previewProduct.barcodeFormat}
                      height={labelCfg.barcodeHeightPx}
                      width={labelCfg.barcodeLineWidth}
                      fontSize={Math.max(9, labelCfg.fontSizePx - 1)}
                    />
                  </div>
                  {labelCfg.showPrice && config.modules.enablePrices && (
                    <div className="font-mono text-sm font-black">
                      {formatMoney(previewProduct.price, config)}
                    </div>
                  )}
                </div>
              </div>

              {/* Controles de Tamaño */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Tamaño de Etiqueta Predefinido
                  </label>
                  <select
                    value={labelCfg.presetId}
                    onChange={(e) => {
                      const preset = LABEL_PRESETS.find((p) => p.id === e.target.value);
                      if (preset) {
                        updateLabel({
                          presetId: preset.id,
                          ...(preset.id !== 'custom' ? { widthMm: preset.w, heightMm: preset.h } : {})
                        });
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {LABEL_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Ancho (mm)</label>
                    <input
                      type="number"
                      min="20"
                      max="120"
                      value={labelCfg.widthMm}
                      onChange={(e) =>
                        updateLabel({ presetId: 'custom', widthMm: Number(e.target.value) || 50 })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Alto (mm)</label>
                    <input
                      type="number"
                      min="15"
                      max="150"
                      value={labelCfg.heightMm}
                      onChange={(e) =>
                        updateLabel({ presetId: 'custom', heightMm: Number(e.target.value) || 25 })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Columnas</label>
                    <select
                      value={labelCfg.columns}
                      onChange={(e) => updateLabel({ columns: Number(e.target.value) as 1 | 2 | 3 })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value={1}>1 por fila</option>
                      <option value={2}>2 por fila</option>
                      <option value={3}>3 por fila</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Alto Barras ({labelCfg.barcodeHeightPx}px)
                    </label>
                    <input
                      type="range"
                      min="22"
                      max="70"
                      value={labelCfg.barcodeHeightPx}
                      onChange={(e) => updateLabel({ barcodeHeightPx: Number(e.target.value) })}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Tamaño Texto ({labelCfg.fontSizePx}px)
                    </label>
                    <input
                      type="range"
                      min="8"
                      max="16"
                      value={labelCfg.fontSizePx}
                      onChange={(e) => updateLabel({ fontSizePx: Number(e.target.value) })}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                </div>

                {config.customFields.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Campo Personalizado en Etiqueta
                    </label>
                    <select
                      value={labelCfg.customFieldKey}
                      onChange={(e) => updateLabel({ customFieldKey: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="">— Ninguno —</option>
                      {config.customFields.map((cf) => (
                        <option key={cf.id} value={cf.key}>
                          Mostrar: {cf.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={labelCfg.showProductName}
                      onChange={(e) => updateLabel({ showProductName: e.target.checked })}
                      className="h-4 w-4 rounded text-indigo-600"
                    />
                    <span>Nombre del artículo</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={labelCfg.showPrice}
                      onChange={(e) => updateLabel({ showPrice: e.target.checked })}
                      className="h-4 w-4 rounded text-indigo-600"
                    />
                    <span>Precio destacado</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={labelCfg.showSku}
                      onChange={(e) => updateLabel({ showSku: e.target.checked })}
                      className="h-4 w-4 rounded text-indigo-600"
                    />
                    <span>Mostrar SKU</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={labelCfg.showBusinessName}
                      onChange={(e) => updateLabel({ showBusinessName: e.target.checked })}
                      className="h-4 w-4 rounded text-indigo-600"
                    />
                    <span>Nombre del negocio</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Pestaña de Configuración y Prueba de Tickets Térmicos 58mm / 80mm */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Ajustes de Tiqueteadora Térmica (58mm / 80mm)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Compatible con cualquier impresora térmica instalada en tu sistema (Epson TM, Xprinter, Pos-58, Pos-80, Bixolon) y también mediante envío directo ESC/POS por puerto USB/Serial.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => updateTicket({ widthMm: 58 })}
                className={`rounded-xl border p-3.5 text-left ${
                  ticketCfg.widthMm === 58
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="font-bold text-sm text-slate-900 dark:text-white">Rollo 58 mm</div>
                <div className="text-xs text-slate-500">Tiqueteadoras compactas / portátiles</div>
              </button>

              <button
                type="button"
                onClick={() => updateTicket({ widthMm: 80 })}
                className={`rounded-xl border p-3.5 text-left ${
                  ticketCfg.widthMm === 80
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="font-bold text-sm text-slate-900 dark:text-white">Rollo 80 mm</div>
                <div className="text-xs text-slate-500">Mostrador estándar con guillotina</div>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Tamaño de Fuente ({ticketCfg.fontSizePt} pt)
                </label>
                <input
                  type="range"
                  min="7"
                  max="12"
                  value={ticketCfg.fontSizePt}
                  onChange={(e) => updateTicket({ fontSizePt: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Baudios ESC/POS USB
                </label>
                <select
                  value={ticketCfg.serialBaudRate}
                  onChange={(e) =>
                    updateTicket({
                      serialBaudRate: Number(e.target.value) as ThermalTicketConfig['serialBaudRate']
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value={9600}>9600 bps (Estándar USB/POS)</option>
                  <option value={19200}>19200 bps</option>
                  <option value={38400}>38400 bps</option>
                  <option value={115200}>115200 bps (Alta velocidad)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ticketCfg.showBusinessHeader}
                  onChange={(e) => updateTicket({ showBusinessHeader: e.target.checked })}
                  className="h-4 w-4 rounded text-indigo-600"
                />
                <span>Imprimir encabezado con nombre y datos del negocio</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ticketCfg.showPricesOnReceipt}
                  onChange={(e) => updateTicket({ showPricesOnReceipt: e.target.checked })}
                  className="h-4 w-4 rounded text-indigo-600"
                />
                <span>Mostrar precios unitarios y total en comprobantes de salida</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ticketCfg.showBarcodeOnReceipt}
                  onChange={(e) => updateTicket({ showBarcodeOnReceipt: e.target.checked })}
                  className="h-4 w-4 rounded text-indigo-600"
                />
                <span>Incluir código de barras del folio al pie del ticket</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => printThermalTicket(sampleMovement, config)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
              >
                <Printer className="h-4 w-4" />
                Imprimir Ticket de Prueba (Navegador)
              </button>

              {supportsWebSerialEscPos() && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await printEscPosTicketViaSerial(sampleMovement, config);
                      onNotify('Ticket de prueba enviado directamente por ESC/POS.', 'success');
                    } catch (err) {
                      onNotify(
                        err instanceof Error ? err.message : 'No se pudo conectar con la impresora serial.',
                        'error'
                      );
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <Usb className="h-4 w-4 text-indigo-600" />
                  Prueba Directa ESC/POS USB
                </button>
              )}
            </div>
          </div>

          {/* Vista Previa de Rollo de Ticket */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center rounded-2xl bg-slate-100 p-6 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <span className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Simulación de Papel Térmico {ticketCfg.widthMm}mm
            </span>
            <div
              style={{ width: ticketCfg.widthMm === 58 ? '235px' : '310px' }}
              className="rounded-sm bg-white p-4 font-mono text-xs text-black shadow-lg border-t-4 border-dashed border-slate-300"
            >
              {ticketCfg.showBusinessHeader && (
                <div className="border-b-2 border-black pb-2 mb-2 text-center">
                  <div className="text-sm font-black uppercase">{config.business.name}</div>
                  {config.business.subtitle && <div className="text-[11px]">{config.business.subtitle}</div>}
                </div>
              )}
              <div className="border-b border-dashed border-black pb-2 mb-2 text-[11px]">
                <div className="font-bold text-center">COMPROBANTE DE SALIDA</div>
                <div>Folio: {sampleMovement.folio}</div>
                <div>Motivo: {sampleMovement.reason}</div>
              </div>
              {sampleMovement.items.map((it, i) => (
                <div key={i} className="border-b border-dashed border-black py-1.5 text-[11px]">
                  <div className="font-bold">{it.productName}</div>
                  <div className="flex justify-between">
                    <span>{it.barcode}</span>
                    <span>
                      {ticketCfg.showPricesOnReceipt && config.modules.enablePrices
                        ? `${it.quantity} x ${formatMoney(it.unitPrice, config)}`
                        : `-${it.quantity} ${it.unit}`}
                    </span>
                  </div>
                </div>
              ))}
              <div className="mt-2 pt-1 border-t-2 border-black flex justify-between font-black text-sm">
                <span>TOTAL:</span>
                <span>
                  {ticketCfg.showPricesOnReceipt && config.modules.enablePrices
                    ? formatMoney(sampleMovement.totalAmount, config)
                    : `${sampleMovement.totalUnits} u.`}
                </span>
              </div>
              {ticketCfg.showBarcodeOnReceipt && (
                <div className="mt-3 flex justify-center">
                  <BarcodeSvg value={sampleMovement.folio} format="CODE128" height={28} width={1.3} fontSize={10} />
                </div>
              )}
              {config.business.receiptFooter && (
                <div className="mt-2 text-center text-[10px]">{config.business.receiptFooter}</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
