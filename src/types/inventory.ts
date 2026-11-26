export type CustomFieldType = 'text' | 'number' | 'date' | 'select' | 'boolean';

export interface CustomFieldDefinition {
  id: string;
  key: string;
  label: string;
  type: CustomFieldType;
  options?: string[]; // Para tipo 'select'
  showInTable: boolean;
  printableOnLabel: boolean;
  required?: boolean;
}

export interface Category {
  id: string;
  name: string;
  color: string; // e.g. 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet' | 'slate'
}

export type BarcodeFormatType = 'CODE128' | 'EAN13' | 'EAN8' | 'CODE39';

export interface Product {
  id: string;
  barcode: string;
  barcodeFormat?: BarcodeFormatType;
  sku: string;
  name: string;
  description?: string;
  categoryId: string;
  stock: number;
  minStock: number;
  unit: string;
  price: number;
  cost: number;
  location: string;
  active: boolean;
  customValues: Record<string, string | number | boolean>;
  createdAt: string;
  updatedAt: string;
}

export type MovementType = 'in' | 'out' | 'adjust';

export interface MovementItem {
  productId: string;
  barcode: string;
  productName: string;
  unit: string;
  quantity: number; // Siempre positivo; en 'adjust' representa el valor absoluto de la diferencia
  delta: number; // Cambio real en stock (+N o -N)
  previousStock: number;
  newStock: number;
  unitPrice: number;
  unitCost: number;
  subtotal: number;
}

export interface StockMovement {
  id: string;
  folio: string; // Ej: MOV-0001
  type: MovementType;
  reason: string; // Ej: 'Venta / Despacho', 'Ingreso de proveedor', 'Conteo físico', 'Merma'
  note?: string;
  items: MovementItem[];
  totalUnits: number;
  totalAmount: number;
  createdAt: string;
  reverted?: boolean;
}

export interface BusinessConfig {
  name: string;
  subtitle: string;
  taxId: string;
  address: string;
  phone: string;
  currencySymbol: string;
  currencyCode: string;
  decimals: number;
  receiptFooter: string;
}

export interface ModulesConfig {
  enablePrices: boolean;
  enableCosts: boolean;
  enableLocations: boolean;
  enableFractionalStock: boolean;
  autoPrintReceiptOnDispatch: boolean;
  soundEffects: boolean;
}

export interface SecurityConfig {
  operatorPinHash: string | null;
  operatorModeActive: boolean;
  warnBeforeUnloadIfUnexported: boolean;
}

export type UnknownBarcodeAction = 'prompt_create' | 'beep_alert';

export interface ScannerConfig {
  enabledGlobally: boolean;
  maxInterKeyMs: number; // Velocidad máxima entre teclas de la pistola (ej: 45ms)
  minBarcodeLength: number;
  terminators: Array<'Enter' | 'Tab'>;
  stripPrefix: string;
  stripSuffix: string;
  defaultBarcodeFormat: BarcodeFormatType;
  unknownBarcodeAction: UnknownBarcodeAction;
}

export interface ThermalTicketConfig {
  widthMm: 58 | 80;
  fontSizePt: number;
  showBarcodeOnReceipt: boolean;
  showPricesOnReceipt: boolean;
  showBusinessHeader: boolean;
  cutFeedLines: number;
  serialBaudRate: 9600 | 19200 | 38400 | 115200;
}

export interface ThermalLabelConfig {
  presetId: string; // '50x25' | '40x30' | '60x40' | '32x20' | '58x40' | 'custom'
  widthMm: number;
  heightMm: number;
  columns: 1 | 2 | 3;
  gapMm: number;
  showBusinessName: boolean;
  showProductName: boolean;
  showPrice: boolean;
  showSku: boolean;
  customFieldKey: string; // Clave opcional de campo personalizado a mostrar en la etiqueta
  barcodeHeightPx: number;
  barcodeLineWidth: number;
  fontSizePx: number;
}

export interface UIConfig {
  theme: 'light' | 'dark';
  density: 'compact' | 'comfortable';
  defaultView: 'table' | 'grid';
}

export interface AppConfig {
  business: BusinessConfig;
  modules: ModulesConfig;
  security: SecurityConfig;
  scanner: ScannerConfig;
  thermal: {
    ticket: ThermalTicketConfig;
    label: ThermalLabelConfig;
  };
  ui: UIConfig;
  units: string[];
  customFields: CustomFieldDefinition[];
}

export interface DocumentMeta {
  app: 'TuInventarioWeb';
  schemaVersion: 1;
  documentId: string;
  presetUsed?: string;
  createdAt: string;
  updatedAt: string;
  lastExportedAt: string | null;
  checksum?: string;
}

export interface TuInventarioDocument {
  $schema: string;
  meta: DocumentMeta;
  config: AppConfig;
  categories: Category[];
  products: Product[];
  movements: StockMovement[];
}

export interface EncryptedInventarioEnvelope {
  app: 'TuInventarioWeb';
  encrypted: true;
  version: 1;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  exportedAt: string;
}

export interface SnapshotRecord {
  id: string;
  label: string;
  reason: 'manual' | 'pre-import' | 'pre-reset' | 'auto';
  createdAt: string;
  productCount: number;
  movementCount: number;
  document: TuInventarioDocument;
}

export type ActiveTab = 'scanner' | 'inventory' | 'movements' | 'thermal' | 'settings';

export type ScannerOperationMode = 'out' | 'in' | 'audit';
