import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Barcode,
  Download,
  FolderSync,
  Heart,
  History,
  Lock,
  Moon,
  Package,
  Printer,
  ShieldCheck,
  Sliders,
  Sun,
  Upload
} from 'lucide-react';
import {
  ActiveTab,
  EncryptedInventarioEnvelope,
  MovementItem,
  MovementType,
  Product,
  ScannerOperationMode,
  SnapshotRecord,
  StockMovement,
  ThermalLabelConfig,
  ThermalTicketConfig,
  TuInventarioDocument
} from './types/inventory';
import {
  computeDocumentChecksum,
  decryptDocumentJson,
  encryptDocumentJson,
  hashPin
} from './lib/crypto';
import {
  createDocumentFromPreset,
  generateId,
  WorkspacePresetInfo
} from './lib/presets';
import { mergeDocuments, validateAndNormalizeJson } from './lib/schemaValidator';
import {
  createSnapshot,
  deleteSnapshot,
  hasCompletedOnboarding,
  listSnapshots,
  loadActiveDocument,
  loadLinkedFileHandle,
  markOnboardingCompleted,
  requestPersistentCache,
  saveActiveDocument,
  saveLinkedFileHandle,
  triggerFileDownload,
  writeDocumentToFileHandle
} from './lib/storage';
import {
  generateInternalCode128,
  ScanMetrics,
  useGlobalBarcodeScanner
} from './lib/barcode';
import {
  playConfirmSuccess,
  playScanNewItem,
  playScanSuccess,
  playScanWarning
} from './lib/sound';
import {
  LabelPrintJobItem,
  printThermalLabels,
  printThermalTicket
} from './lib/thermalPrint';
import { DraftScanLine, ScannerWorkspace } from './components/ScannerWorkspace';
import { InventoryView } from './components/InventoryView';
import { MovementsView } from './components/MovementsView';
import { ThermalCenterView } from './components/ThermalCenterView';
import { SettingsJsonView } from './components/SettingsJsonView';
import { ProductModal } from './components/ProductModal';
import { WelcomeModal } from './components/WelcomeModal';
import { SupportModal } from './components/SupportModal';

export function App() {
  const [doc, setDoc] = useState<TuInventarioDocument | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');
  const [scannerMode, setScannerMode] = useState<ScannerOperationMode>('out');
  const [draftLines, setDraftLines] = useState<DraftScanLine[]>([]);
  const [labelQueue, setLabelQueue] = useState<LabelPrintJobItem[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([]);
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [linkedHandle, setLinkedHandle] = useState<FileSystemFileHandle | null>(null);

  // Modales
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prefilledBarcode, setPrefilledBarcode] = useState<string | undefined>(undefined);

  // Importación JSON interactiva (Reemplazar vs Fusionar / Descifrar)
  const [pendingImportDoc, setPendingImportDoc] = useState<{
    doc: TuInventarioDocument;
    warnings: string[];
  } | null>(null);
  const [pendingEncryptedEnvelope, setPendingEncryptedEnvelope] =
    useState<EncryptedInventarioEnvelope | null>(null);
  const [decryptPasswordInput, setDecryptPasswordInput] = useState('');

  // Notificaciones y estado en vivo
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);
  const [lastScanInfo, setLastScanInfo] = useState<{
    code: string;
    status: 'ok' | 'new' | 'warn';
    message: string;
    metrics?: ScanMetrics;
  } | null>(null);

  const quickImportRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Carga inicial desde Caché Local (IndexedDB + Espejo)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const persistInfo = await requestPersistentCache();
      if (mounted) setStoragePersisted(persistInfo.persisted);

      const loaded = await loadActiveDocument();
      const snaps = await listSnapshots();
      const handle = await loadLinkedFileHandle();

      if (!mounted) return;
      setSnapshots(snaps);
      if (handle) setLinkedHandle(handle);

      if (loaded) {
        setDoc(loaded);
      } else {
        const initial = createDocumentFromPreset('kiosco');
        const saved = await saveActiveDocument(initial);
        setDoc(saved);
        if (!hasCompletedOnboarding()) {
          setWelcomeOpen(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Sincronizar modo oscuro en <html>
  useEffect(() => {
    if (!doc) return;
    const root = window.document.documentElement;
    if (doc.config.ui.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [doc?.config.ui.theme]);

  // Persistir automáticamente cada cambio en IndexedDB + archivo vinculado en disco si existe
  const persistUpdatedDoc = useCallback(
    (updater: (prev: TuInventarioDocument) => TuInventarioDocument) => {
      setDoc((prev) => {
        if (!prev) return prev;
        const updated: TuInventarioDocument = {
          ...updater(prev),
          meta: {
            ...prev.meta,
            updatedAt: new Date().toISOString()
          }
        };
        saveActiveDocument(updated).then((withChecksum) => {
          if (linkedHandle) {
            writeDocumentToFileHandle(linkedHandle, withChecksum).catch(() => {});
          }
        });
        return updated;
      });
    },
    [linkedHandle]
  );

  const isOperatorLocked = Boolean(
    doc?.config.security.operatorPinHash && doc?.config.security.operatorModeActive
  );

  // Procesador central de códigos de barras (tanto desde pistola global como buscador)
  const handleProcessBarcode = useCallback(
    (rawCode: string, metrics?: ScanMetrics) => {
      if (!doc) return;
      const code = rawCode.trim();
      if (!code) return;

      const found = doc.products.find(
        (p) =>
          p.barcode.trim().toLowerCase() === code.toLowerCase() ||
          (p.sku && p.sku.trim().toLowerCase() === code.toLowerCase())
      );

      // Si el usuario está en el Centro Térmico de etiquetas, sumar a la cola de impresión
      if (activeTab === 'thermal' && found) {
        playScanSuccess(doc.config.modules.soundEffects);
        setLabelQueue((prev) => {
          const ex = prev.find((i) => i.product.id === found.id);
          if (ex) {
            return prev.map((i) =>
              i.product.id === found.id ? { ...i, copies: i.copies + 1 } : i
            );
          }
          return [...prev, { product: found, copies: 1 }];
        });
        notify(`Etiqueta sumada a la cola: ${found.name}`);
        return;
      }

      // Si no está en la pestaña de operación ni en etiquetas, llevarlo directo a Operación Rápida
      if (activeTab !== 'scanner') {
        setActiveTab('scanner');
      }

      if (found) {
        if (scannerMode === 'out' && found.stock <= 0) {
          playScanWarning(doc.config.modules.soundEffects);
          setLastScanInfo({
            code: found.barcode,
            status: 'warn',
            message: `"${found.name}" figura sin stock (${found.stock} ${found.unit}), agregado con advertencia.`,
            metrics
          });
        } else {
          playScanSuccess(doc.config.modules.soundEffects);
          setLastScanInfo({
            code: found.barcode,
            status: 'ok',
            message: `${found.name} (${found.stock} ${found.unit} disponibles)`,
            metrics
          });
        }

        setDraftLines((prev) => {
          const existing = prev.find((l) => l.product.id === found.id);
          if (existing) {
            return prev.map((l) =>
              l.product.id === found.id ? { ...l, quantity: l.quantity + 1 } : l
            );
          }
          return [
            {
              product: found,
              quantity: scannerMode === 'audit' ? found.stock : 1
            },
            ...prev
          ];
        });
      } else {
        playScanNewItem(doc.config.modules.soundEffects);
        setLastScanInfo({
          code,
          status: 'new',
          message: `Código "${code}" no registrado todavía.`,
          metrics
        });
        if (doc.config.scanner.unknownBarcodeAction === 'prompt_create') {
          setEditingProduct(null);
          setPrefilledBarcode(code);
          setProductModalOpen(true);
        }
      }
    },
    [doc, activeTab, scannerMode, notify]
  );

  // Activar escucha global de pistola lectora cuando no hay modales bloqueantes abiertos
  useGlobalBarcodeScanner(
    doc?.config.scanner || {
      enabledGlobally: true,
      maxInterKeyMs: 50,
      minBarcodeLength: 3,
      terminators: ['Enter', 'Tab'],
      stripPrefix: '',
      stripSuffix: '',
      defaultBarcodeFormat: 'CODE128',
      unknownBarcodeAction: 'prompt_create'
    },
    handleProcessBarcode,
    Boolean(doc) &&
      !productModalOpen &&
      !welcomeOpen &&
      !supportModalOpen &&
      !pendingImportDoc &&
      !pendingEncryptedEnvelope
  );

  // Atajos globales de navegación F1..F5 (cuando no hay F2/F4 ocupado por borrador)
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setActiveTab('scanner');
      } else if (e.key === 'F3') {
        e.preventDefault();
        setActiveTab('movements');
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  // Confirmar un movimiento de stock (Salida / Entrada / Ajuste)
  const handleCommitMovement = (
    type: MovementType,
    lines: DraftScanLine[],
    reason: string,
    note: string,
    printAfterCommit: boolean
  ): StockMovement | null => {
    if (!doc || lines.length === 0) return null;

    const now = new Date().toISOString();
    const folioNum = doc.movements.length + 1;
    const folio = `MOV-${String(folioNum).padStart(4, '0')}`;

    const movementItems: MovementItem[] = [];
    const stockUpdates = new Map<string, number>();
    let totalUnits = 0;
    let totalAmount = 0;

    for (const line of lines) {
      const prod = line.product;
      const prevStock = prod.stock;
      let newStock = prevStock;
      let delta = 0;
      let qty = line.quantity;

      if (type === 'out') {
        delta = -qty;
        newStock = Math.round((prevStock - qty) * 100) / 100;
      } else if (type === 'in') {
        delta = qty;
        newStock = Math.round((prevStock + qty) * 100) / 100;
      } else {
        newStock = Math.round(qty * 100) / 100;
        delta = Math.round((newStock - prevStock) * 100) / 100;
        qty = Math.abs(delta);
      }

      const subtotal = qty * prod.price;
      totalUnits += qty;
      totalAmount += subtotal;
      stockUpdates.set(prod.id, newStock);

      movementItems.push({
        productId: prod.id,
        barcode: prod.barcode,
        productName: prod.name,
        unit: prod.unit,
        quantity: qty,
        delta,
        previousStock: prevStock,
        newStock,
        unitPrice: prod.price,
        unitCost: prod.cost,
        subtotal
      });
    }

    const movement: StockMovement = {
      id: generateId('mov'),
      folio,
      type,
      reason,
      note: note.trim() || undefined,
      items: movementItems,
      totalUnits: Math.round(totalUnits * 100) / 100,
      totalAmount: Math.round(totalAmount * 100) / 100,
      createdAt: now
    };

    persistUpdatedDoc((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        stockUpdates.has(p.id)
          ? { ...p, stock: stockUpdates.get(p.id)!, updatedAt: now }
          : p
      ),
      movements: [movement, ...prev.movements]
    }));

    playConfirmSuccess(doc.config.modules.soundEffects);
    notify(`Movimiento ${folio} registrado correctamente.`);

    if (printAfterCommit || (type === 'out' && doc.config.modules.autoPrintReceiptOnDispatch)) {
      setTimeout(() => printThermalTicket(movement, doc.config), 100);
    }

    return movement;
  };

  // Ajuste rápido +1 / -1 desde la tabla de inventario
  const handleQuickDeltaStock = (product: Product, delta: number) => {
    if (!doc) return;
    handleCommitMovement(
      delta > 0 ? 'in' : 'out',
      [{ product, quantity: Math.abs(delta) }],
      'Ajuste rápido en catálogo',
      '',
      false
    );
  };

  // Revertir un movimiento del Kardex
  const handleRevertMovement = (movement: StockMovement) => {
    if (!doc || movement.reverted) return;
    const now = new Date().toISOString();
    const reverseDeltas = new Map<string, number>();
    for (const it of movement.items) {
      reverseDeltas.set(it.productId, (reverseDeltas.get(it.productId) || 0) - it.delta);
    }

    persistUpdatedDoc((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        reverseDeltas.has(p.id)
          ? {
              ...p,
              stock: Math.round((p.stock + reverseDeltas.get(p.id)!) * 100) / 100,
              updatedAt: now
            }
          : p
      ),
      movements: prev.movements.map((m) =>
        m.id === movement.id ? { ...m, reverted: true } : m
      )
    }));

    notify(`Movimiento ${movement.folio} revertido y stock restaurado.`);
  };

  // Guardar Producto Nuevo o Editado
  const handleSaveProduct = (savedProduct: Product, printAfter: boolean) => {
    if (!doc) return;
    const exists = doc.products.some((p) => p.id === savedProduct.id);

    persistUpdatedDoc((prev) => ({
      ...prev,
      products: exists
        ? prev.products.map((p) => (p.id === savedProduct.id ? savedProduct : p))
        : [savedProduct, ...prev.products]
    }));

    // Si venía de un escaneo de código nuevo en Modo Entrada, agregarlo directo al borrador
    if (!exists && prefilledBarcode && activeTab === 'scanner' && scannerMode === 'in') {
      setDraftLines((prev) => [{ product: savedProduct, quantity: savedProduct.stock || 1 }, ...prev]);
    }

    setProductModalOpen(false);
    setEditingProduct(null);
    setPrefilledBarcode(undefined);
    notify(exists ? `Producto "${savedProduct.name}" actualizado.` : `Producto "${savedProduct.name}" creado.`);

    if (printAfter) {
      setTimeout(() => printThermalLabels([{ product: savedProduct, copies: 1 }], doc.config), 120);
    }
  };

  // Exportar JSON Estándar
  const handleExportJson = async () => {
    if (!doc) return;
    const now = new Date().toISOString();
    const checksum = await computeDocumentChecksum(doc);
    const exportDoc: TuInventarioDocument = {
      ...doc,
      meta: {
        ...doc.meta,
        lastExportedAt: now,
        checksum
      }
    };

    setDoc(exportDoc);
    await saveActiveDocument(exportDoc);

    const slug = doc.config.business.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'inventario';
    const dateStr = now.slice(0, 10);
    triggerFileDownload(JSON.stringify(exportDoc, null, 2), `${slug}-${dateStr}.json`);
    notify('Archivo maestro .json exportado con hash de integridad.');
  };

  // Exportar JSON Cifrado AES-256
  const handleExportEncryptedJson = async (password: string) => {
    if (!doc) return;
    try {
      const envelope = await encryptDocumentJson(doc, password);
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerFileDownload(
        JSON.stringify(envelope, null, 2),
        `inventario-blindado-${dateStr}.json`
      );
      notify('Archivo .json cifrado con AES-256 exportado correctamente.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al cifrar archivo.', 'error');
    }
  };

  // Procesar archivo JSON importado
  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const validation = await validateAndNormalizeJson(raw);

      if (!validation.valid) {
        notify(validation.error || 'Archivo JSON inválido.', 'error');
        return;
      }

      if (validation.isEncrypted && validation.envelope) {
        setPendingEncryptedEnvelope(validation.envelope);
        setWelcomeOpen(false);
        return;
      }

      if (validation.document) {
        setPendingImportDoc({
          doc: validation.document,
          warnings: validation.warnings
        });
        setWelcomeOpen(false);
      }
    } catch {
      notify('El archivo seleccionado no tiene un formato JSON válido.', 'error');
    }
  };

  const applyImportedDocument = async (strategy: 'replace' | 'merge') => {
    if (!pendingImportDoc || !doc) return;
    // Crear punto de restauración automático antes de tocar los datos actuales
    const snap = await createSnapshot(doc, 'Respaldo previo a importación JSON', 'pre-import');
    if (snap) {
      setSnapshots(await listSnapshots());
    }

    const nextDoc =
      strategy === 'replace'
        ? pendingImportDoc.doc
        : mergeDocuments(doc, pendingImportDoc.doc);

    const saved = await saveActiveDocument(nextDoc);
    setDoc(saved);
    setDraftLines([]);
    setPendingImportDoc(null);
    markOnboardingCompleted();
    notify(
      strategy === 'replace'
        ? `Inventario cargado (${saved.products.length} productos). Se guardó copia previa en caché.`
        : `Inventarios fusionados (${saved.products.length} productos totales).`
    );
  };

  // Vincular archivo .json físico en disco
  const handleLinkLocalFile = async () => {
    if (!doc || !window.showSaveFilePicker) return;
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: 'mi-inventario-maestro.json',
        types: [
          {
            description: 'Archivo Maestro TuInventarioWeb (.json)',
            accept: { 'application/json': ['.json'] }
          }
        ]
      });
      const ok = await writeDocumentToFileHandle(handle, doc);
      if (ok) {
        await saveLinkedFileHandle(handle);
        setLinkedHandle(handle);
        notify(`Archivo "${handle.name}" vinculado: auto-guardado en disco activo.`);
      }
    } catch {
      // Usuario canceló selector
    }
  };

  if (!doc) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm font-bold text-slate-500">Cargando caché local blindada…</div>
      </div>
    );
  }

  const lowOrOutCount = doc.products.filter((p) => p.stock <= p.minStock).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      {/* Barra Superior Clara y Compacta */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-indigo-600 shadow-xs">
              <Barcode className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {doc.config.business.name}
                </h1>
                {isOperatorLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <Lock className="h-2.5 w-2.5" />
                    Mostrador
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  Pistola Lista
                </span>
                <span>·</span>
                <span className="hidden sm:inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-indigo-500" />
                  100% Caché Local
                </span>
                {linkedHandle && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold">
                      <FolderSync className="h-3 w-3" />
                      {linkedHandle.name}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Botones Rápidos Universales JSON + Tema */}
          <div className="flex items-center gap-2">
            <input
              ref={quickImportRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportJsonFile(f);
                e.target.value = '';
              }}
            />
            {!isOperatorLocked && (
              <button
                type="button"
                onClick={() => quickImportRef.current?.click()}
                title="Importar archivo .json"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Upload className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="hidden md:inline">Importar JSON</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportJson}
              title="Descargar copia maestra .json"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Guardar .JSON</span>
            </button>

            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              title="Apoyar el desarrollo libre (el.mistico) y compartir"
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200/80 bg-rose-50/70 px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
            >
              <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" />
              <span className="hidden lg:inline">Apoyar</span>
            </button>

            <button
              type="button"
              onClick={() =>
                persistUpdatedDoc((prev) => ({
                  ...prev,
                  config: {
                    ...prev.config,
                    ui: {
                      ...prev.config.ui,
                      theme: prev.config.ui.theme === 'dark' ? 'light' : 'dark'
                    }
                  }
                }))
              }
              title="Cambiar tema claro / oscuro"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {doc.config.ui.theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Navegación Principal en 5 Pilares Claros */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {(
              [
                { id: 'scanner', label: 'Escáner / Operación', icon: Barcode, badge: draftLines.length || null },
                { id: 'inventory', label: 'Inventario', icon: Package, badge: lowOrOutCount > 0 ? lowOrOutCount : null },
                { id: 'movements', label: 'Movimientos', icon: History, badge: null },
                { id: 'thermal', label: 'Impresión Térmica', icon: Printer, badge: labelQueue.length || null },
                { id: 'settings', label: 'Personalizar y JSON', icon: Sliders, badge: null }
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold transition-colors ${
                    active
                      ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.badge !== null && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black ${
                        item.id === 'inventory'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {activeTab === 'scanner' && (
          <ScannerWorkspace
            mode={scannerMode}
            onModeChange={setScannerMode}
            draftLines={draftLines}
            onDraftLinesChange={setDraftLines}
            products={doc.products}
            categories={doc.categories}
            config={doc.config}
            lastScanInfo={lastScanInfo}
            onProcessBarcode={(code) => handleProcessBarcode(code)}
            onCommitMovement={handleCommitMovement}
            onOpenNewProductWithCode={(barcode) => {
              setEditingProduct(null);
              setPrefilledBarcode(barcode);
              setProductModalOpen(true);
            }}
            onPrintSingleLabel={(prod) => printThermalLabels([{ product: prod, copies: 1 }], doc.config)}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryView
            products={doc.products}
            categories={doc.categories}
            config={doc.config}
            isOperatorLocked={isOperatorLocked}
            onNewProduct={() => {
              setEditingProduct(null);
              setPrefilledBarcode(undefined);
              setProductModalOpen(true);
            }}
            onEditProduct={(prod) => {
              setEditingProduct(prod);
              setPrefilledBarcode(undefined);
              setProductModalOpen(true);
            }}
            onDuplicateProduct={(prod) => {
              const existingCodes = new Set(doc.products.map((p) => p.barcode.toLowerCase()));
              const copy: Product = {
                ...prod,
                id: generateId('prod'),
                barcode: generateInternalCode128(existingCodes, prod.name.slice(0, 3)),
                barcodeFormat: 'CODE128',
                name: `${prod.name} (Copia)`
              };
              setEditingProduct(copy);
              setProductModalOpen(true);
            }}
            onDeleteProduct={(prod) => {
              if (!window.confirm(`¿Eliminar "${prod.name}" del inventario?`)) return;
              persistUpdatedDoc((prev) => ({
                ...prev,
                products: prev.products.filter((p) => p.id !== prod.id)
              }));
              notify(`Producto "${prod.name}" eliminado.`);
            }}
            onQuickDeltaStock={handleQuickDeltaStock}
            onPrintSingleLabel={(prod) => printThermalLabels([{ product: prod, copies: 1 }], doc.config)}
            onSendBatchToLabelCenter={(selected) => {
              setLabelQueue(selected.map((p) => ({ product: p, copies: 1 })));
              setActiveTab('thermal');
              notify(`${selected.length} productos enviados al Centro de Etiquetas Térmicas.`);
            }}
          />
        )}

        {activeTab === 'movements' && (
          <MovementsView
            movements={doc.movements}
            config={doc.config}
            isOperatorLocked={isOperatorLocked}
            onRevertMovement={handleRevertMovement}
            onNotify={notify}
          />
        )}

        {activeTab === 'thermal' && (
          <ThermalCenterView
            products={doc.products}
            movements={doc.movements}
            config={doc.config}
            labelQueue={labelQueue}
            onLabelQueueChange={setLabelQueue}
            onUpdateThermalConfig={(nextLabel: ThermalLabelConfig, nextTicket: ThermalTicketConfig) =>
              persistUpdatedDoc((prev) => ({
                ...prev,
                config: {
                  ...prev.config,
                  thermal: { label: nextLabel, ticket: nextTicket }
                }
              }))
            }
            onNotify={notify}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsJsonView
            document={doc}
            snapshots={snapshots}
            storagePersisted={storagePersisted}
            linkedFileName={linkedHandle?.name || null}
            isOperatorLocked={isOperatorLocked}
            onUpdateDocument={persistUpdatedDoc}
            onExportJson={handleExportJson}
            onExportEncryptedJson={handleExportEncryptedJson}
            onImportJsonFile={handleImportJsonFile}
            onLinkLocalJsonFile={handleLinkLocalFile}
            onUnlinkLocalJsonFile={async () => {
              await saveLinkedFileHandle(null);
              setLinkedHandle(null);
              notify('Archivo en disco desvinculado.');
            }}
            onCreateManualSnapshot={async () => {
              const snap = await createSnapshot(
                doc,
                `Copia manual (${doc.products.length} productos)`,
                'manual'
              );
              if (snap) {
                setSnapshots(await listSnapshots());
                notify('Punto de restauración creado en caché local.');
              }
            }}
            onRestoreSnapshot={async (snap) => {
              if (!window.confirm(`¿Restaurar inventario al punto "${snap.label}"?`)) return;
              await createSnapshot(doc, 'Respaldo automático previo a restauración', 'auto');
              const saved = await saveActiveDocument(snap.document);
              setDoc(saved);
              setSnapshots(await listSnapshots());
              notify('Punto de restauración aplicado con éxito.');
            }}
            onDeleteSnapshot={async (id) => {
              await deleteSnapshot(id);
              setSnapshots(await listSnapshots());
            }}
            onOpenPresetsModal={() => setWelcomeOpen(true)}
            onToggleOperatorLock={async (pinAttempt?: string) => {
              if (!doc.config.security.operatorPinHash) return false;
              if (doc.config.security.operatorModeActive) {
                const attemptHash = await hashPin(pinAttempt || '');
                if (attemptHash !== doc.config.security.operatorPinHash) {
                  notify('PIN incorrecto.', 'error');
                  return false;
                }
                persistUpdatedDoc((prev) => ({
                  ...prev,
                  config: {
                    ...prev.config,
                    security: { ...prev.config.security, operatorModeActive: false }
                  }
                }));
                notify('Modo Administrador desbloqueado.');
                return true;
              } else {
                persistUpdatedDoc((prev) => ({
                  ...prev,
                  config: {
                    ...prev.config,
                    security: { ...prev.config.security, operatorModeActive: true }
                  }
                }));
                notify('Modo Operador bloqueado.');
                return true;
              }
            }}
            onNotify={notify}
          />
        )}
      </main>

      {/* Pie de página sobrio: Identidad local-first + Donación voluntaria sutil */}
      <footer className="border-t border-slate-200/80 bg-white/70 py-3.5 text-xs text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/60 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex items-center gap-2 text-center sm:text-left">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
            <span>
              <strong>TuInventarioWeb</strong> · Acceso libre, sin servidores ni suscripciones · Todo vive en tu caché local y archivo <code className="font-mono">.json</code>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-700"
            >
              <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
              <span>¿Te aporta valor? Impulsa más herramientas · Alias:</span>
              <strong className="font-mono text-indigo-600 dark:text-indigo-400">el.mistico</strong>
            </button>
          </div>
        </div>
      </footer>

      {/* Modal de Comunidad, Viralidad y Apoyo Voluntario */}
      <SupportModal
        isOpen={supportModalOpen}
        productCount={doc.products.length}
        movementCount={doc.movements.length}
        onClose={() => setSupportModalOpen(false)}
        onNotify={notify}
      />

      {/* Modal de Crear / Editar Producto */}
      <ProductModal
        isOpen={productModalOpen}
        initialProduct={editingProduct}
        prefilledBarcode={prefilledBarcode}
        categories={doc.categories}
        config={doc.config}
        existingProducts={doc.products}
        isOperatorLocked={isOperatorLocked}
        onClose={() => {
          setProductModalOpen(false);
          setEditingProduct(null);
          setPrefilledBarcode(undefined);
        }}
        onSave={handleSaveProduct}
      />

      {/* Modal de Bienvenida y Selección de Plantilla Inicial */}
      <WelcomeModal
        isOpen={welcomeOpen}
        canDismiss={hasCompletedOnboarding()}
        onClose={() => {
          markOnboardingCompleted();
          setWelcomeOpen(false);
        }}
        onSelectPreset={async (presetId: WorkspacePresetInfo['id']) => {
          if (hasCompletedOnboarding() && doc.products.length > 0) {
            await createSnapshot(doc, 'Respaldo previo a cambio de plantilla', 'pre-reset');
            setSnapshots(await listSnapshots());
          }
          const fresh = createDocumentFromPreset(presetId);
          const saved = await saveActiveDocument(fresh);
          setDoc(saved);
          setDraftLines([]);
          markOnboardingCompleted();
          setWelcomeOpen(false);
          notify('Espacio de trabajo configurado y guardado en tu caché local.');
        }}
        onImportFile={handleImportJsonFile}
      />

      {/* Modal de Confirmación de Importación JSON (Reemplazar vs Fusionar) */}
      {pendingImportDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Archivo JSON Validado Correctamente
            </h3>
            <div className="rounded-xl bg-slate-50 p-3.5 text-xs space-y-1 dark:bg-slate-800">
              <div>
                Negocio en archivo: <strong>{pendingImportDoc.doc.config.business.name}</strong>
              </div>
              <div>
                Productos: <strong>{pendingImportDoc.doc.products.length}</strong> · Categorías:{' '}
                <strong>{pendingImportDoc.doc.categories.length}</strong> · Movimientos:{' '}
                <strong>{pendingImportDoc.doc.movements.length}</strong>
              </div>
            </div>

            {pendingImportDoc.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                {pendingImportDoc.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-600 dark:text-slate-400">
              Antes de continuar se guardará automáticamente un <strong>Punto de Restauración</strong> de tus datos actuales en la caché local.
            </p>

            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingImportDoc(null)}
                className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => applyImportedDocument('merge')}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
              >
                Fusionar con Actual
              </button>
              <button
                type="button"
                onClick={() => applyImportedDocument('replace')}
                className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                Reemplazar Todo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal para Descifrar Archivo JSON Blindado con AES-256 */}
      {pendingEncryptedEnvelope && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const decrypted = await decryptDocumentJson(
                  pendingEncryptedEnvelope,
                  decryptPasswordInput
                );
                const validated = await validateAndNormalizeJson(decrypted);
                if (!validated.valid || !validated.document) {
                  notify(validated.error || 'Estructura interna inválida.', 'error');
                  return;
                }
                setPendingEncryptedEnvelope(null);
                setDecryptPasswordInput('');
                setPendingImportDoc({
                  doc: validated.document,
                  warnings: validated.warnings
                });
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Contraseña incorrecta.', 'error');
              }
            }}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
          >
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Archivo JSON Cifrado (AES-256)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Ingresa la contraseña con la que se protegió este respaldo para abrirlo en tu navegador:
            </p>
            <input
              type="password"
              autoFocus
              value={decryptPasswordInput}
              onChange={(e) => setDecryptPasswordInput(e.target.value)}
              placeholder="Contraseña del respaldo..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingEncryptedEnvelope(null);
                  setDecryptPasswordInput('');
                }}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                Descifrar y Continuar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Notificación flotante */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-2xl px-4 py-3 text-xs font-bold text-white shadow-xl transition-all ${
            toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900 dark:bg-indigo-600'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
export default App;
