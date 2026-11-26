import React, { useRef, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  FolderSync,
  HardDrive,
  History,
  Lock,
  Plus,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Upload
} from 'lucide-react';
import {
  Category,
  CustomFieldDefinition,
  CustomFieldType,
  SnapshotRecord,
  TuInventarioDocument
} from '../types/inventory';
import { hashPin } from '../lib/crypto';
import { generateId } from '../lib/presets';
import { exportProductsToCsv } from '../lib/schemaValidator';
import { supportsDirectFileSync, triggerFileDownload } from '../lib/storage';

interface SettingsJsonViewProps {
  document: TuInventarioDocument;
  snapshots: SnapshotRecord[];
  storagePersisted: boolean;
  linkedFileName: string | null;
  isOperatorLocked: boolean;
  onUpdateDocument: (updater: (prev: TuInventarioDocument) => TuInventarioDocument) => void;
  onExportJson: () => void;
  onExportEncryptedJson: (password: string) => void;
  onImportJsonFile: (file: File) => void;
  onLinkLocalJsonFile: () => void;
  onUnlinkLocalJsonFile: () => void;
  onCreateManualSnapshot: () => void;
  onRestoreSnapshot: (snap: SnapshotRecord) => void;
  onDeleteSnapshot: (id: string) => void;
  onOpenPresetsModal: () => void;
  onToggleOperatorLock: (pinAttempt?: string) => Promise<boolean>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export const SettingsJsonView: React.FC<SettingsJsonViewProps> = ({
  document,
  snapshots,
  storagePersisted,
  linkedFileName,
  isOperatorLocked,
  onUpdateDocument,
  onExportJson,
  onExportEncryptedJson,
  onImportJsonFile,
  onLinkLocalJsonFile,
  onUnlinkLocalJsonFile,
  onCreateManualSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onOpenPresetsModal,
  onToggleOperatorLock,
  onNotify
}) => {
  const [section, setSection] = useState<'json' | 'custom' | 'scanner' | 'security'>('json');
  const [showRawJson, setShowRawJson] = useState(false);
  const [encryptPassword, setEncryptPassword] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Campos para agregar nuevo Campo Personalizado
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<CustomFieldType>('text');
  const [newFieldOptions, setNewFieldOptions] = useState('');

  // Campos para agregar nueva Categoría / Unidad
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState('indigo');
  const [newUnitName, setNewUnitName] = useState('');

  // Calibrador interactivo de pistola
  const [calibratorBuffer, setCalibratorBuffer] = useState('');
  const [calibratorResult, setCalibratorResult] = useState<{
    code: string;
    avgMs: number;
    maxMs: number;
    terminator: string;
    recommendedMs: number;
  } | null>(null);
  const calTimesRef = useRef<number[]>([]);
  const calCharsRef = useRef<string[]>([]);

  // PIN de seguridad
  const [newPin, setNewPin] = useState('');
  const [unlockPinInput, setUnlockPinInput] = useState('');

  const { config, categories } = document;

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newFieldLabel.trim();
    if (!label) return;
    const key = label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    if (!key || config.customFields.some((f) => f.key === key)) {
      onNotify('Ya existe un campo personalizado con ese nombre.', 'error');
      return;
    }

    const field: CustomFieldDefinition = {
      id: generateId('cf'),
      key,
      label,
      type: newFieldType,
      options:
        newFieldType === 'select'
          ? newFieldOptions
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      showInTable: true,
      printableOnLabel: true
    };

    onUpdateDocument((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        customFields: [...prev.config.customFields, field]
      }
    }));

    setNewFieldLabel('');
    setNewFieldOptions('');
    onNotify(`Campo personalizado "${label}" agregado a tus productos y al JSON.`, 'success');
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCategoryName.trim();
    if (!name) return;
    const cat: Category = {
      id: generateId('cat'),
      name,
      color: newCategoryColor
    };
    onUpdateDocument((prev) => ({
      ...prev,
      categories: [...prev.categories, cat]
    }));
    setNewCategoryName('');
    onNotify(`Categoría "${name}" creada.`, 'success');
  };

  const handleCalibratorKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const now = performance.now();
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const code = calCharsRef.current.join('');
      const ts = calTimesRef.current;
      if (code.length >= 2 && ts.length >= 2) {
        const total = ts[ts.length - 1] - ts[0];
        const avg = Math.round((total / (ts.length - 1)) * 10) / 10;
        let maxGap = 0;
        for (let i = 1; i < ts.length; i++) {
          maxGap = Math.max(maxGap, ts[i] - ts[i - 1]);
        }
        const recommended = Math.min(120, Math.max(30, Math.ceil(maxGap + 20)));
        setCalibratorResult({
          code,
          avgMs: avg,
          maxMs: Math.round(maxGap),
          terminator: e.key,
          recommendedMs: recommended
        });
      }
      calCharsRef.current = [];
      calTimesRef.current = [];
      setCalibratorBuffer('');
      return;
    }

    if (e.key.length === 1) {
      calCharsRef.current.push(e.key);
      calTimesRef.current.push(now);
      setCalibratorBuffer(calCharsRef.current.join(''));
    }
  };

  const handleDownloadCsv = () => {
    const csv = exportProductsToCsv(document);
    const datePart = new Date().toISOString().slice(0, 10);
    triggerFileDownload(csv, `inventario-${datePart}.csv`, 'text/csv');
    onNotify('Planilla CSV compatible con Excel descargada.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Pestañas Internas */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'json', label: 'Archivo JSON y Caché Blindado', icon: Database },
            { id: 'custom', label: 'Negocio y Campos Personalizados', icon: Sliders },
            { id: 'scanner', label: 'Calibrar Pistola Lectora', icon: Barcode },
            { id: 'security', label: 'Modo Mostrador / PIN', icon: Shield }
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
                section === tab.id
                  ? 'bg-slate-900 text-white shadow-xs dark:bg-indigo-600'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SECCIÓN 1: ARCHIVO MAESTRO JSON Y BLINDAJE LOCAL */}
      {section === 'json' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Tarjeta Principal de Exportación / Importación */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Archivo Maestro <code className="font-mono text-indigo-600 dark:text-indigo-400">.json</code>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Contiene productos, stock, movimientos, campos propios, etiquetas térmicas y calibración de tu pistola en un único archivo portable.
                  </p>
                </div>
                <span
                  className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    storagePersisted
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                  }`}
                >
                  <HardDrive className="h-3 w-3" />
                  {storagePersisted ? 'Caché Persistente Blindada' : 'Caché Local Activa'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onExportJson}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-xs hover:bg-indigo-700"
                >
                  <Download className="h-4 w-4" />
                  Exportar Inventario .JSON
                </button>

                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onImportJsonFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isOperatorLocked}
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <Upload className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Importar Archivo .JSON
                </button>
              </div>

              {/* Vinculación Directa a Disco (Auto-guardado en archivo local) */}
              {supportsDirectFileSync() && (
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                        <FolderSync className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        {linkedFileName
                          ? `Auto-sincronizando en disco: ${linkedFileName}`
                          : 'Vincular archivo .json directo en tu PC / Pendrive'}
                      </div>
                      <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 mt-0.5">
                        Cada cambio en tu stock se guarda automáticamente en ese archivo físico sin pedir descargas repetidas.
                      </p>
                    </div>
                    {linkedFileName ? (
                      <button
                        type="button"
                        onClick={onUnlinkLocalJsonFile}
                        className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-slate-900 dark:text-indigo-300"
                      >
                        Desvincular
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onLinkLocalJsonFile}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                      >
                        Vincular Archivo
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Exportación Cifrada AES-256 + CSV + Plantillas */}
              <div className="border-t border-slate-200 pt-3 space-y-3 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Respaldo Blindado con Contraseña (AES-256-GCM)
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={encryptPassword}
                    onChange={(e) => setEncryptPassword(e.target.value)}
                    placeholder="Contraseña para cifrar el .json..."
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={!encryptPassword.trim()}
                    onClick={() => {
                      onExportEncryptedJson(encryptPassword);
                      setEncryptPassword('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-700"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Exportar Cifrado
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                    Exportar CSV (Excel)
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowRawJson((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    <Eye className="h-3.5 w-3.5 text-indigo-600" />
                    {showRawJson ? 'Ocultar estructura JSON' : 'Inspeccionar JSON en vivo'}
                  </button>

                  {!isOperatorLocked && (
                    <button
                      type="button"
                      onClick={onOpenPresetsModal}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                      Cambiar Plantilla / Reiniciar
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Puntos de Restauración Locales en Caché */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Puntos de Restauración en Caché Local
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Copias automáticas guardadas dentro de IndexedDB antes de importaciones o cambios masivos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onCreateManualSnapshot}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-indigo-600"
                >
                  <History className="h-3.5 w-3.5" />
                  Crear Copia Ahora
                </button>
              </div>

              {snapshots.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                  Aún no hay puntos de restauración guardados. Crea uno con 1 clic arriba.
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {snapshots.map((snap) => (
                    <div key={snap.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">{snap.label}</div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(snap.createdAt).toLocaleString('es-AR')} · {snap.productCount} prod. ·{' '}
                          {snap.movementCount} mov.
                        </div>
                      </div>
                      {!isOperatorLocked && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onRestoreSnapshot(snap)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restaurar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSnapshot(snap.id)}
                            className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {showRawJson && (
            <div className="rounded-2xl border border-slate-200 bg-slate-950 p-4 text-slate-100 shadow-inner">
              <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                <span> Esquema Maestro TuInventarioWeb v1 — Solo lectura en vivo</span>
                <span className="font-mono">Checksum: {document.meta.checksum?.slice(0, 16) || 'calculado al guardar'}…</span>
              </div>
              <pre className="max-h-96 overflow-auto font-mono text-xs leading-relaxed text-emerald-300">
                {JSON.stringify(document, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* SECCIÓN 2: PERSONALIZACIÓN TOTAL DEL NEGOCIO, MÓDULOS Y CAMPOS PROPIOS */}
      {section === 'custom' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Identidad y Módulos */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Datos del Negocio y Módulos Activos
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Nombre del Comercio / Depósito
                </label>
                <input
                  type="text"
                  disabled={isOperatorLocked}
                  value={config.business.name}
                  onChange={(e) =>
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        business: { ...prev.config.business, name: e.target.value }
                      }
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Subtítulo / Rubro
                </label>
                <input
                  type="text"
                  disabled={isOperatorLocked}
                  value={config.business.subtitle}
                  onChange={(e) =>
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        business: { ...prev.config.business, subtitle: e.target.value }
                      }
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Símbolo de Moneda
                </label>
                <input
                  type="text"
                  disabled={isOperatorLocked}
                  value={config.business.currencySymbol}
                  onChange={(e) =>
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        business: { ...prev.config.business, currencySymbol: e.target.value || '$' }
                      }
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Teléfono / Dirección (Ticket)
                </label>
                <input
                  type="text"
                  disabled={isOperatorLocked}
                  value={config.business.phone}
                  onChange={(e) =>
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        business: { ...prev.config.business, phone: e.target.value }
                      }
                    }))
                  }
                  placeholder="Opcional en tickets"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Pie de Ticket Térmico
                </label>
                <input
                  type="text"
                  disabled={isOperatorLocked}
                  value={config.business.receiptFooter}
                  onChange={(e) =>
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        business: { ...prev.config.business, receiptFooter: e.target.value }
                      }
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2.5 text-xs dark:border-slate-800">
              <div className="font-bold uppercase tracking-wider text-slate-500">
                Activar o Simplificar Funciones
              </div>
              {(
                [
                  { key: 'enablePrices', label: 'Manejar Precios de Venta y Totales' },
                  { key: 'enableCosts', label: 'Manejar Costos de Compra y Valorización' },
                  { key: 'enableLocations', label: 'Mostrar Ubicación Física / Góndola / Estante' },
                  { key: 'enableFractionalStock', label: 'Permitir Cantidades con Decimales (kg, metros, litros)' },
                  { key: 'soundEffects', label: 'Sonidos Acústicos al Escanear y Confirmar' }
                ] as const
              ).map((mod) => (
                <label key={mod.key} className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isOperatorLocked}
                    checked={config.modules[mod.key]}
                    onChange={(e) =>
                      onUpdateDocument((prev) => ({
                        ...prev,
                        config: {
                          ...prev.config,
                          modules: { ...prev.config.modules, [mod.key]: e.target.checked }
                        }
                      }))
                    }
                    className="h-4 w-4 rounded text-indigo-600"
                  />
                  <span className="font-medium text-slate-700 dark:text-slate-200">{mod.label}</span>
                </label>
              ))}
            </div>

            {/* Categorías y Unidades */}
            <div className="border-t border-slate-200 pt-3 space-y-3 dark:border-slate-800">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Categorías</div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((c) => (
                  <span
                    key={c.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {c.name}
                    {categories.length > 1 && !isOperatorLocked && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDocument((prev) => ({
                            ...prev,
                            categories: prev.categories.filter((x) => x.id !== c.id)
                          }))
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {!isOperatorLocked && (
                <form onSubmit={handleAddCategory} className="flex gap-2">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Nueva categoría..."
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <select
                    value={newCategoryColor}
                    onChange={(e) => setNewCategoryColor(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="indigo">Índigo</option>
                    <option value="emerald">Verde</option>
                    <option value="amber">Ámbar</option>
                    <option value="rose">Coral</option>
                    <option value="sky">Cielo</option>
                    <option value="violet">Violeta</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white dark:bg-indigo-600"
                  >
                    Agregar
                  </button>
                </form>
              )}

              {/* Unidades personalizadas */}
              <div className="pt-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Unidades de Medida ({config.units.join(', ')})
                </div>
                {!isOperatorLocked && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const u = newUnitName.trim();
                      if (!u || config.units.includes(u)) return;
                      onUpdateDocument((prev) => ({
                        ...prev,
                        config: { ...prev.config, units: [...prev.config.units, u] }
                      }));
                      setNewUnitName('');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={newUnitName}
                      onChange={(e) => setNewUnitName(e.target.value)}
                      placeholder="Agregar unidad (ej: docena, rollo, litro)..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <button
                      type="submit"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      + Unidad
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>

          {/* Creador Dinámico de Campos Personalizados */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Campos Personalizados de Productos
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Adapta el inventario exactamente a tu rubro: agrega Talle, Color, Vencimiento, Lote, Marca, Pasillo, Compatibilidad o cualquier dato que necesites ver e imprimir en tus etiquetas.
              </p>
            </div>

            {!isOperatorLocked && (
              <form
                onSubmit={handleAddCustomField}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Nombre del Campo
                    </label>
                    <input
                      type="text"
                      value={newFieldLabel}
                      onChange={(e) => setNewFieldLabel(e.target.value)}
                      placeholder="Ej: Vencimiento / Talle / Marca"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Tipo de Dato
                    </label>
                    <select
                      value={newFieldType}
                      onChange={(e) => setNewFieldType(e.target.value as CustomFieldType)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="text">Texto libre</option>
                      <option value="number">Número</option>
                      <option value="date">Fecha (ej: Vencimiento)</option>
                      <option value="select">Lista desplegable</option>
                      <option value="boolean">Casilla Sí / No</option>
                    </select>
                  </div>
                </div>

                {newFieldType === 'select' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Opciones separadas por coma
                    </label>
                    <input
                      type="text"
                      value={newFieldOptions}
                      onChange={(e) => setNewFieldOptions(e.target.value)}
                      placeholder="Ej: S, M, L, XL"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar Campo al Sistema
                </button>
              </form>
            )}

            {config.customFields.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                No tienes campos personalizados extra activos.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {config.customFields.map((cf) => (
                  <div key={cf.id} className="flex items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white">{cf.label}</span>
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        {cf.type}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cf.showInTable}
                          onChange={(e) =>
                            onUpdateDocument((prev) => ({
                              ...prev,
                              config: {
                                ...prev.config,
                                customFields: prev.config.customFields.map((item) =>
                                  item.id === cf.id ? { ...item, showInTable: e.target.checked } : item
                                )
                              }
                            }))
                          }
                          className="h-3.5 w-3.5 rounded text-indigo-600"
                        />
                        <span>Visible en tabla</span>
                      </label>
                      {!isOperatorLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDocument((prev) => ({
                              ...prev,
                              config: {
                                ...prev.config,
                                customFields: prev.config.customFields.filter((item) => item.id !== cf.id)
                              }
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECCIÓN 3: CALIBRADOR INTERACTIVO DE PISTOLA DE CÓDIGOS DE BARRA */}
      {section === 'scanner' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Probador y Auto-Calibrador de Pistola Lectora
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Todas las pistolas USB o inalámbricas (2.4GHz / Bluetooth HID) envían pulsaciones rápidas seguidas de Enter o Tab. Haz clic abajo y dispara cualquier código para medir tu lectora en vivo:
            </p>

            <input
              type="text"
              data-scanner-input="true"
              value={calibratorBuffer}
              onChange={() => {}}
              onKeyDown={handleCalibratorKeyDown}
              placeholder="Haz clic aquí y dispara un código con tu pistola..."
              className="w-full rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-50/40 px-4 py-3.5 font-mono text-sm font-bold text-indigo-900 placeholder:text-indigo-400 focus:border-indigo-600 focus:outline-none dark:bg-indigo-950/30 dark:text-indigo-200"
            />

            {calibratorResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 dark:border-emerald-900 dark:bg-emerald-950/40">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  ¡Lectura detectada! Código: <span className="font-mono">{calibratorResult.code}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-white p-2 dark:bg-slate-900">
                    <div className="text-[10px] text-slate-500">Promedio</div>
                    <div className="font-mono font-bold">{calibratorResult.avgMs} ms</div>
                  </div>
                  <div className="rounded-lg bg-white p-2 dark:bg-slate-900">
                    <div className="text-[10px] text-slate-500">Salto máx.</div>
                    <div className="font-mono font-bold">{calibratorResult.maxMs} ms</div>
                  </div>
                  <div className="rounded-lg bg-white p-2 dark:bg-slate-900">
                    <div className="text-[10px] text-slate-500">Tecla final</div>
                    <div className="font-mono font-bold">{calibratorResult.terminator}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        scanner: {
                          ...prev.config.scanner,
                          maxInterKeyMs: calibratorResult.recommendedMs,
                          terminators: Array.from(
                            new Set([
                              ...prev.config.scanner.terminators,
                              calibratorResult.terminator as 'Enter' | 'Tab'
                            ])
                          )
                        }
                      }
                    }));
                    onNotify(
                      `Pistola calibrada a ${calibratorResult.recommendedMs}ms con terminador ${calibratorResult.terminator}.`,
                      'success'
                    );
                  }}
                  className="w-full rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Aplicar Calibración Óptima ({calibratorResult.recommendedMs} ms)
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Parámetros Avanzados de Escaneo
            </h3>

            <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={config.scanner.enabledGlobally}
                onChange={(e) =>
                  onUpdateDocument((prev) => ({
                    ...prev,
                    config: {
                      ...prev.config,
                      scanner: { ...prev.config.scanner, enabledGlobally: e.target.checked }
                    }
                  }))
                }
                className="h-4 w-4 rounded text-indigo-600"
              />
              <span>Escucha Global Activa (escanea sin hacer clic en buscadores)</span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Umbral de Velocidad entre Teclas ({config.scanner.maxInterKeyMs} ms)
              </label>
              <input
                type="range"
                min="20"
                max="120"
                value={config.scanner.maxInterKeyMs}
                onChange={(e) =>
                  onUpdateDocument((prev) => ({
                    ...prev,
                    config: {
                      ...prev.config,
                      scanner: { ...prev.config.scanner, maxInterKeyMs: Number(e.target.value) }
                    }
                  }))
                }
                className="w-full accent-indigo-600"
              />
              <p className="text-[11px] text-slate-500">
                Pistolas USB cableadas suelen usar 15–35ms; pistolas Bluetooth inalámbricas 35–75ms.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Recortar Prefijo
                </label>
                <input
                  type="text"
                  value={config.scanner.stripPrefix}
                  onChange={(e) =>
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        scanner: { ...prev.config.scanner, stripPrefix: e.target.value }
                      }
                    }))
                  }
                  placeholder="Opcional"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Recortar Sufijo
                </label>
                <input
                  type="text"
                  value={config.scanner.stripSuffix}
                  onChange={(e) =>
                    onUpdateDocument((prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        scanner: { ...prev.config.scanner, stripSuffix: e.target.value }
                      }
                    }))
                  }
                  placeholder="Opcional"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Al escanear un código desconocido
              </label>
              <select
                value={config.scanner.unknownBarcodeAction}
                onChange={(e) =>
                  onUpdateDocument((prev) => ({
                    ...prev,
                    config: {
                      ...prev.config,
                      scanner: {
                        ...prev.config.scanner,
                        unknownBarcodeAction: e.target.value as 'prompt_create' | 'beep_alert'
                      }
                    }
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="prompt_create">
                  Abrir automáticamente ventana de Alta Rápida con el código cargado
                </option>
                <option value="beep_alert">
                  Solo emitir alerta sonora y mostrar botón opcional para crearlo
                </option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* SECCIÓN 4: MODO OPERADOR / MOSTRADOR BLINDADO */}
      {section === 'security' && (
        <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
              {isOperatorLocked ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Blindaje de Mostrador (PIN de Administrador)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ideal si la computadora está en un mostrador compartido: permite vender, recibir y escanear con normalidad, pero oculta costos y bloquea eliminaciones o importaciones sin el PIN.
              </p>
            </div>
          </div>

          {!config.security.operatorPinHash ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newPin.trim().length < 4) {
                  onNotify('El PIN debe tener al menos 4 caracteres.', 'error');
                  return;
                }
                const hashed = await hashPin(newPin);
                onUpdateDocument((prev) => ({
                  ...prev,
                  config: {
                    ...prev.config,
                    security: {
                      ...prev.config.security,
                      operatorPinHash: hashed,
                      operatorModeActive: true
                    }
                  }
                }));
                setNewPin('');
                onNotify('PIN configurado y Modo Mostrador activado.', 'success');
              }}
              className="flex gap-2 pt-2"
            >
              <input
                type="password"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Crear PIN (mínimo 4 dígitos)..."
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700"
              >
                Activar PIN
              </button>
            </form>
          ) : isOperatorLocked ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await onToggleOperatorLock(unlockPinInput);
                if (ok) setUnlockPinInput('');
              }}
              className="space-y-3 pt-2"
            >
              <div className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                Modo Operador activo: los costos, borrados y reemplazos de base están protegidos.
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={unlockPinInput}
                  onChange={(e) => setUnlockPinInput(e.target.value)}
                  placeholder="Ingresa tu PIN de Administrador..."
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white dark:bg-indigo-600"
                >
                  Desbloquear
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onToggleOperatorLock()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Lock className="h-4 w-4" />
                Volver a Bloquear Modo Operador
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateDocument((prev) => ({
                    ...prev,
                    config: {
                      ...prev.config,
                      security: {
                        ...prev.config.security,
                        operatorPinHash: null,
                        operatorModeActive: false
                      }
                    }
                  }));
                  onNotify('PIN local eliminado.', 'success');
                }}
                className="rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
              >
                Quitar PIN por completo
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
