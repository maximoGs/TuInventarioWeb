import { AppConfig, Category, Product, TuInventarioDocument } from '../types/inventory';

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const time = Date.now().toString(36).slice(-5);
  return `${prefix}_${time}${rand}`;
}

export function createBaseConfig(): AppConfig {
  return {
    business: {
      name: 'Mi Inventario',
      subtitle: 'Control de Stock y Despacho',
      taxId: '',
      address: '',
      phone: '',
      currencySymbol: '$',
      currencyCode: 'USD',
      decimals: 2,
      receiptFooter: '¡Gracias por su preferencia!'
    },
    modules: {
      enablePrices: true,
      enableCosts: true,
      enableLocations: true,
      enableFractionalStock: false,
      autoPrintReceiptOnDispatch: false,
      soundEffects: true
    },
    security: {
      operatorPinHash: null,
      operatorModeActive: false,
      warnBeforeUnloadIfUnexported: true
    },
    scanner: {
      enabledGlobally: true,
      maxInterKeyMs: 50,
      minBarcodeLength: 3,
      terminators: ['Enter', 'Tab'],
      stripPrefix: '',
      stripSuffix: '',
      defaultBarcodeFormat: 'CODE128',
      unknownBarcodeAction: 'prompt_create'
    },
    thermal: {
      ticket: {
        widthMm: 80,
        fontSizePt: 9,
        showBarcodeOnReceipt: true,
        showPricesOnReceipt: true,
        showBusinessHeader: true,
        cutFeedLines: 4,
        serialBaudRate: 9600
      },
      label: {
        presetId: '50x25',
        widthMm: 50,
        heightMm: 25,
        columns: 1,
        gapMm: 2,
        showBusinessName: false,
        showProductName: true,
        showPrice: true,
        showSku: true,
        customFieldKey: '',
        barcodeHeightPx: 36,
        barcodeLineWidth: 1.5,
        fontSizePx: 11
      }
    },
    ui: {
      theme: 'light',
      density: 'comfortable',
      defaultView: 'table'
    },
    units: ['u.', 'kg', 'g', 'L', 'm', 'pack', 'caja', 'par'],
    customFields: []
  };
}

export interface WorkspacePresetInfo {
  id: 'blank' | 'kiosco' | 'ferreteria' | 'indumentaria' | 'deposito';
  title: string;
  subtitle: string;
  badge: string;
  highlights: string[];
}

export const WORKSPACE_PRESETS: WorkspacePresetInfo[] = [
  {
    id: 'blank',
    title: 'Empezar en Blanco',
    subtitle: 'Base limpia lista para cargar o escanear tus propios productos desde cero.',
    badge: 'Limpio',
    highlights: ['Sin productos de prueba', 'Categoría General lista', '100% adaptable']
  },
  {
    id: 'kiosco',
    title: 'Comercio / Minimarket',
    subtitle: 'Ideal para mostrador con lectura rápida EAN-13, precios, vencimientos y tickets.',
    badge: 'Popular',
    highlights: ['Precios y márgenes', 'Campo Vencimiento y Marca', 'Productos demo escaneables']
  },
  {
    id: 'ferreteria',
    title: 'Ferretería / Repuestos',
    subtitle: 'Soporta cantidades fraccionarias (metros, kilos), medidas, pasillos y SKUs.',
    badge: 'Técnico',
    highlights: ['Stock con decimales', 'Campos Medida y Marca', 'Ubicación por estante']
  },
  {
    id: 'indumentaria',
    title: 'Tienda de Ropa / Calzado',
    subtitle: 'Variantes con Talle, Color y Temporada imprimibles directamente en la etiqueta térmica.',
    badge: 'Etiquetas',
    highlights: ['Talle y Color en etiquetas', 'Códigos CODE128 propios', 'Control de stock mínimo']
  },
  {
    id: 'deposito',
    title: 'Depósito Puro (Sin Precios)',
    subtitle: 'Enfocado 100% en entradas, salidas, conteo físico, lotes y ubicación sin montos.',
    badge: 'Logística',
    highlights: ['Precios desactivados', 'Campos Lote y Proveedor', 'Remitos de movimiento']
  }
];

export function createDocumentFromPreset(presetId: WorkspacePresetInfo['id']): TuInventarioDocument {
  const now = new Date().toISOString();
  const config = createBaseConfig();
  let categories: Category[] = [
    { id: 'cat_general', name: 'General', color: 'slate' }
  ];
  let products: Product[] = [];

  if (presetId === 'kiosco') {
    config.business.name = 'Minimarket Central';
    config.business.subtitle = 'Ventas y Control de Stock';
    config.scanner.defaultBarcodeFormat = 'EAN13';
    config.customFields = [
      {
        id: 'cf_marca',
        key: 'marca',
        label: 'Marca',
        type: 'text',
        showInTable: true,
        printableOnLabel: false
      },
      {
        id: 'cf_vencimiento',
        key: 'vencimiento',
        label: 'Vencimiento',
        type: 'date',
        showInTable: true,
        printableOnLabel: true
      }
    ];
    categories = [
      { id: 'cat_bebidas', name: 'Bebidas', color: 'sky' },
      { id: 'cat_almacen', name: 'Almacén', color: 'amber' },
      { id: 'cat_snacks', name: 'Golosinas y Snacks', color: 'rose' },
      { id: 'cat_limpieza', name: 'Limpieza', color: 'emerald' }
    ];
    products = [
      {
        id: 'prod_1',
        barcode: '7790895000997',
        barcodeFormat: 'EAN13',
        sku: 'BEB-001',
        name: 'Gaseosa Cola 1.5L',
        categoryId: 'cat_bebidas',
        stock: 28,
        minStock: 10,
        unit: 'u.',
        price: 2.5,
        cost: 1.65,
        location: 'Heladera 1',
        active: true,
        customValues: { marca: 'Clásica', vencimiento: '2027-05-15' },
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod_2',
        barcode: '7790040112209',
        barcodeFormat: 'EAN13',
        sku: 'ALM-014',
        name: 'Galletitas de Agua Pack x3',
        categoryId: 'cat_almacen',
        stock: 6,
        minStock: 8,
        unit: 'pack',
        price: 1.9,
        cost: 1.2,
        location: 'Góndola A2',
        active: true,
        customValues: { marca: 'TrigoSur', vencimiento: '2027-03-10' },
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod_3',
        barcode: '7791293041155',
        barcodeFormat: 'EAN13',
        sku: 'SNK-009',
        name: 'Alfajor Triple Chocolate 70g',
        categoryId: 'cat_snacks',
        stock: 42,
        minStock: 12,
        unit: 'u.',
        price: 1.15,
        cost: 0.7,
        location: 'Mostrador',
        active: true,
        customValues: { marca: 'DelSur', vencimiento: '2027-02-28' },
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod_4',
        barcode: '7790742331002',
        barcodeFormat: 'EAN13',
        sku: 'BEB-008',
        name: 'Agua Mineral Sin Gas 500ml',
        categoryId: 'cat_bebidas',
        stock: 0,
        minStock: 15,
        unit: 'u.',
        price: 0.95,
        cost: 0.45,
        location: 'Heladera 2',
        active: true,
        customValues: { marca: 'Andina', vencimiento: '2027-09-01' },
        createdAt: now,
        updatedAt: now
      }
    ];
  } else if (presetId === 'ferreteria') {
    config.business.name = 'Ferretería Industrial';
    config.business.subtitle = 'Repuestos, Tornillería y Herramientas';
    config.modules.enableFractionalStock = true;
    config.customFields = [
      {
        id: 'cf_medida',
        key: 'medida',
        label: 'Medida / Norma',
        type: 'text',
        showInTable: true,
        printableOnLabel: true
      },
      {
        id: 'cf_marca',
        key: 'marca',
        label: 'Marca',
        type: 'text',
        showInTable: true,
        printableOnLabel: false
      }
    ];
    config.thermal.label.customFieldKey = 'medida';
    categories = [
      { id: 'cat_herr', name: 'Herramientas', color: 'indigo' },
      { id: 'cat_elec', name: 'Electricidad', color: 'amber' },
      { id: 'cat_torn', name: 'Bulonería y Fijaciones', color: 'slate' }
    ];
    products = [
      {
        id: 'prod_f1',
        barcode: 'FER-10021',
        barcodeFormat: 'CODE128',
        sku: 'CAB-25MM',
        name: 'Cable Unipolar Normalizado Azul',
        categoryId: 'cat_elec',
        stock: 85.5,
        minStock: 25,
        unit: 'm',
        price: 0.85,
        cost: 0.5,
        location: 'Pasillo 2 · Estante B',
        active: true,
        customValues: { medida: '2.5 mm²', marca: 'Prysmian' },
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod_f2',
        barcode: 'FER-20408',
        barcodeFormat: 'CODE128',
        sku: 'TOR-8X40',
        name: 'Caja Tornillo Autoperforante Hexagonal',
        categoryId: 'cat_torn',
        stock: 4,
        minStock: 5,
        unit: 'caja',
        price: 12.5,
        cost: 7.8,
        location: 'Gavetero C-14',
        active: true,
        customValues: { medida: '14 x 2" (x100u)', marca: 'Tel' },
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod_f3',
        barcode: 'FER-30990',
        barcodeFormat: 'CODE128',
        sku: 'HER-045',
        name: 'Cinta Métrica Profesional Engomada',
        categoryId: 'cat_herr',
        stock: 11,
        minStock: 4,
        unit: 'u.',
        price: 9.9,
        cost: 6.1,
        location: 'Panel Frontal 1',
        active: true,
        customValues: { medida: '5 metros x 19mm', marca: 'Stanley' },
        createdAt: now,
        updatedAt: now
      }
    ];
  } else if (presetId === 'indumentaria') {
    config.business.name = 'Estudio Urbano';
    config.business.subtitle = 'Indumentaria y Calzado';
    config.customFields = [
      {
        id: 'cf_talle',
        key: 'talle',
        label: 'Talle',
        type: 'select',
        options: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '38', '39', '40', '41', '42', 'Único'],
        showInTable: true,
        printableOnLabel: true
      },
      {
        id: 'cf_color',
        key: 'color',
        label: 'Color',
        type: 'text',
        showInTable: true,
        printableOnLabel: true
      }
    ];
    config.thermal.label.customFieldKey = 'talle';
    categories = [
      { id: 'cat_rem', name: 'Remeras y Tops', color: 'violet' },
      { id: 'cat_pan', name: 'Pantalones y Jeans', color: 'indigo' },
      { id: 'cat_cal', name: 'Calzado', color: 'emerald' }
    ];
    products = [
      {
        id: 'prod_i1',
        barcode: 'IND-REM-NEG-M',
        barcodeFormat: 'CODE128',
        sku: 'REM-OV-M',
        name: 'Remera Oversize Algodón Peinado',
        categoryId: 'cat_rem',
        stock: 9,
        minStock: 3,
        unit: 'u.',
        price: 22,
        cost: 11,
        location: 'Perchero A1',
        active: true,
        customValues: { talle: 'M', color: 'Negro' },
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod_i2',
        barcode: 'IND-REM-NEG-L',
        barcodeFormat: 'CODE128',
        sku: 'REM-OV-L',
        name: 'Remera Oversize Algodón Peinado',
        categoryId: 'cat_rem',
        stock: 2,
        minStock: 3,
        unit: 'u.',
        price: 22,
        cost: 11,
        location: 'Perchero A1',
        active: true,
        customValues: { talle: 'L', color: 'Negro' },
        createdAt: now,
        updatedAt: now
      }
    ];
  } else if (presetId === 'deposito') {
    config.business.name = 'Depósito Central';
    config.business.subtitle = 'Control Interno de Existencias y Remitos';
    config.modules.enablePrices = false;
    config.modules.enableCosts = false;
    config.thermal.ticket.showPricesOnReceipt = false;
    config.thermal.label.showPrice = false;
    config.customFields = [
      {
        id: 'cf_lote',
        key: 'lote',
        label: 'Lote',
        type: 'text',
        showInTable: true,
        printableOnLabel: true
      },
      {
        id: 'cf_proveedor',
        key: 'proveedor',
        label: 'Proveedor',
        type: 'text',
        showInTable: true,
        printableOnLabel: false
      }
    ];
    config.thermal.label.customFieldKey = 'lote';
    categories = [
      { id: 'cat_ins', name: 'Insumos Operativos', color: 'sky' },
      { id: 'cat_emb', name: 'Embalaje y Despacho', color: 'amber' },
      { id: 'cat_ter', name: 'Producto Terminado', color: 'emerald' }
    ];
    products = [
      {
        id: 'prod_d1',
        barcode: 'DEP-CAJ-4030',
        barcodeFormat: 'CODE128',
        sku: 'EMB-4030',
        name: 'Caja Corrugada Doble Triple 40x30x30',
        categoryId: 'cat_emb',
        stock: 240,
        minStock: 100,
        unit: 'u.',
        price: 0,
        cost: 0,
        location: 'Rack 01 · Nivel 2',
        active: true,
        customValues: { lote: 'L-2026-11', proveedor: 'Cartonera Sur' },
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'prod_d2',
        barcode: 'DEP-STR-500',
        barcodeFormat: 'CODE128',
        sku: 'EMB-FILM',
        name: 'Rollo Film Stretch 50cm x 5kg',
        categoryId: 'cat_emb',
        stock: 5,
        minStock: 8,
        unit: 'u.',
        price: 0,
        cost: 0,
        location: 'Rack 01 · Nivel 1',
        active: true,
        customValues: { lote: 'L-2026-09', proveedor: 'PlastPack' },
        createdAt: now,
        updatedAt: now
      }
    ];
  }

  return {
    $schema: 'https://tuinventarioweb.local/schema/v1.json',
    meta: {
      app: 'TuInventarioWeb',
      schemaVersion: 1,
      documentId: generateId('doc'),
      presetUsed: presetId,
      createdAt: now,
      updatedAt: now,
      lastExportedAt: null
    },
    config,
    categories,
    products,
    movements: []
  };
}
