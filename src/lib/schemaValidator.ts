import {
  Category,
  CustomFieldDefinition,
  EncryptedInventarioEnvelope,
  Product,
  StockMovement,
  TuInventarioDocument
} from '../types/inventory';
import { computeDocumentChecksum } from './crypto';
import { createBaseConfig, generateId } from './presets';

export interface ValidationResult {
  valid: boolean;
  isEncrypted?: boolean;
  envelope?: EncryptedInventarioEnvelope;
  document?: TuInventarioDocument;
  checksumVerified?: boolean;
  warnings: string[];
  error?: string;
}

export function isEncryptedEnvelope(raw: unknown): raw is EncryptedInventarioEnvelope {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.encrypted === true &&
    obj.cipher === 'AES-256-GCM' &&
    typeof obj.ciphertextBase64 === 'string' &&
    typeof obj.saltBase64 === 'string' &&
    typeof obj.ivBase64 === 'string'
  );
}

export async function validateAndNormalizeJson(raw: unknown): Promise<ValidationResult> {
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      warnings,
      error: 'El archivo no contiene un objeto JSON válido de TuInventarioWeb.'
    };
  }

  if (isEncryptedEnvelope(raw)) {
    return {
      valid: true,
      isEncrypted: true,
      envelope: raw,
      warnings
    };
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.products)) {
    return {
      valid: false,
      warnings,
      error: 'Estructura inválida: falta la colección "products" en el archivo JSON.'
    };
  }

  const baseConfig = createBaseConfig();
  const rawConfig = (obj.config && typeof obj.config === 'object' ? obj.config : {}) as Record<string, unknown>;

  const mergedConfig = {
    ...baseConfig,
    business: {
      ...baseConfig.business,
      ...((rawConfig.business as object) || {})
    },
    modules: {
      ...baseConfig.modules,
      ...((rawConfig.modules as object) || {})
    },
    security: {
      ...baseConfig.security,
      ...((rawConfig.security as object) || {})
    },
    scanner: {
      ...baseConfig.scanner,
      ...((rawConfig.scanner as object) || {})
    },
    thermal: {
      ticket: {
        ...baseConfig.thermal.ticket,
        ...(((rawConfig.thermal as Record<string, unknown>)?.ticket as object) || {})
      },
      label: {
        ...baseConfig.thermal.label,
        ...(((rawConfig.thermal as Record<string, unknown>)?.label as object) || {})
      }
    },
    ui: {
      ...baseConfig.ui,
      ...((rawConfig.ui as object) || {})
    },
    units: Array.isArray(rawConfig.units) && rawConfig.units.length > 0
      ? rawConfig.units.map(String)
      : baseConfig.units,
    customFields: Array.isArray(rawConfig.customFields)
      ? (rawConfig.customFields as CustomFieldDefinition[]).filter(
          (f) => f && typeof f.key === 'string' && typeof f.label === 'string'
        )
      : []
  };

  const now = new Date().toISOString();
  const rawCategories = Array.isArray(obj.categories) ? obj.categories : [];
  const categories: Category[] =
    rawCategories.length > 0
      ? rawCategories.map((c: Record<string, unknown>, idx: number) => ({
          id: typeof c?.id === 'string' && c.id ? c.id : `cat_${idx + 1}`,
          name: typeof c?.name === 'string' && c.name ? c.name : `Categoría ${idx + 1}`,
          color: typeof c?.color === 'string' && c.color ? c.color : 'slate'
        }))
      : [{ id: 'cat_general', name: 'General', color: 'slate' }];

  const defaultCatId = categories[0].id;
  const seenBarcodes = new Set<string>();

  const products: Product[] = (obj.products as Array<Record<string, unknown>>).map((p, idx) => {
    const barcode = String(p?.barcode ?? '').trim() || `SIN-COD-${idx + 1}`;
    if (seenBarcodes.has(barcode.toLowerCase())) {
      warnings.push(`Código de barras duplicado detectado: "${barcode}".`);
    }
    seenBarcodes.add(barcode.toLowerCase());

    return {
      id: typeof p?.id === 'string' && p.id ? p.id : generateId('prod'),
      barcode,
      barcodeFormat:
        p?.barcodeFormat === 'EAN13' ||
        p?.barcodeFormat === 'EAN8' ||
        p?.barcodeFormat === 'CODE39' ||
        p?.barcodeFormat === 'CODE128'
          ? p.barcodeFormat
          : undefined,
      sku: typeof p?.sku === 'string' ? p.sku : '',
      name: typeof p?.name === 'string' && p.name.trim() ? p.name.trim() : `Producto ${idx + 1}`,
      description: typeof p?.description === 'string' ? p.description : '',
      categoryId:
        typeof p?.categoryId === 'string' && categories.some((c) => c.id === p.categoryId)
          ? p.categoryId
          : defaultCatId,
      stock: Number.isFinite(Number(p?.stock)) ? Number(p.stock) : 0,
      minStock: Number.isFinite(Number(p?.minStock)) ? Number(p.minStock) : 0,
      unit: typeof p?.unit === 'string' && p.unit ? p.unit : 'u.',
      price: Number.isFinite(Number(p?.price)) ? Math.max(0, Number(p.price)) : 0,
      cost: Number.isFinite(Number(p?.cost)) ? Math.max(0, Number(p.cost)) : 0,
      location: typeof p?.location === 'string' ? p.location : '',
      active: typeof p?.active === 'boolean' ? p.active : true,
      customValues:
        p?.customValues && typeof p.customValues === 'object' && !Array.isArray(p.customValues)
          ? (p.customValues as Record<string, string | number | boolean>)
          : {},
      createdAt: typeof p?.createdAt === 'string' ? p.createdAt : now,
      updatedAt: typeof p?.updatedAt === 'string' ? p.updatedAt : now
    };
  });

  const movements: StockMovement[] = Array.isArray(obj.movements)
    ? (obj.movements as StockMovement[]).filter((m) => m && typeof m.id === 'string' && Array.isArray(m.items))
    : [];

  const rawMeta = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<string, unknown>;

  const normalizedDoc: TuInventarioDocument = {
    $schema: 'https://tuinventarioweb.local/schema/v1.json',
    meta: {
      app: 'TuInventarioWeb',
      schemaVersion: 1,
      documentId: typeof rawMeta.documentId === 'string' ? rawMeta.documentId : generateId('doc'),
      presetUsed: typeof rawMeta.presetUsed === 'string' ? rawMeta.presetUsed : undefined,
      createdAt: typeof rawMeta.createdAt === 'string' ? rawMeta.createdAt : now,
      updatedAt: typeof rawMeta.updatedAt === 'string' ? rawMeta.updatedAt : now,
      lastExportedAt: typeof rawMeta.lastExportedAt === 'string' ? rawMeta.lastExportedAt : null,
      checksum: typeof rawMeta.checksum === 'string' ? rawMeta.checksum : undefined
    },
    config: mergedConfig,
    categories,
    products,
    movements
  };

  let checksumVerified = true;
  if (normalizedDoc.meta.checksum) {
    const calculated = await computeDocumentChecksum(normalizedDoc);
    if (calculated !== normalizedDoc.meta.checksum) {
      checksumVerified = false;
      warnings.push(
        'El archivo fue editado manualmente fuera de la aplicación (el hash de integridad cambió), pero su estructura es válida.'
      );
    }
  }

  return {
    valid: true,
    document: normalizedDoc,
    checksumVerified,
    warnings
  };
}

export function mergeDocuments(
  current: TuInventarioDocument,
  incoming: TuInventarioDocument
): TuInventarioDocument {
  const now = new Date().toISOString();

  // Fusionar categorías por nombre
  const mergedCategories = [...current.categories];
  const catMap = new Map<string, string>(); // incomingCatId -> targetCatId
  for (const incCat of incoming.categories) {
    const existing = mergedCategories.find(
      (c) => c.name.trim().toLowerCase() === incCat.name.trim().toLowerCase()
    );
    if (existing) {
      catMap.set(incCat.id, existing.id);
    } else {
      const newCat = { ...incCat, id: generateId('cat') };
      mergedCategories.push(newCat);
      catMap.set(incCat.id, newCat.id);
    }
  }

  // Fusionar campos personalizados por key
  const mergedFields = [...current.config.customFields];
  for (const f of incoming.config.customFields) {
    if (!mergedFields.some((ef) => ef.key === f.key)) {
      mergedFields.push(f);
    }
  }

  // Fusionar productos por barcode (actualiza datos o agrega nuevos)
  const mergedProducts = [...current.products];
  for (const incProd of incoming.products) {
    const mappedCatId = catMap.get(incProd.categoryId) || mergedCategories[0]?.id || 'cat_general';
    const idx = mergedProducts.findIndex(
      (p) => p.barcode.trim().toLowerCase() === incProd.barcode.trim().toLowerCase()
    );
    if (idx >= 0) {
      mergedProducts[idx] = {
        ...mergedProducts[idx],
        name: incProd.name || mergedProducts[idx].name,
        price: incProd.price || mergedProducts[idx].price,
        cost: incProd.cost || mergedProducts[idx].cost,
        stock: incProd.stock,
        minStock: incProd.minStock,
        location: incProd.location || mergedProducts[idx].location,
        customValues: {
          ...mergedProducts[idx].customValues,
          ...incProd.customValues
        },
        updatedAt: now
      };
    } else {
      mergedProducts.push({
        ...incProd,
        id: generateId('prod'),
        categoryId: mappedCatId,
        updatedAt: now
      });
    }
  }

  // Fusionar movimientos sin duplicar IDs
  const movIds = new Set(current.movements.map((m) => m.id));
  const mergedMovements = [
    ...incoming.movements.filter((m) => !movIds.has(m.id)),
    ...current.movements
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    ...current,
    meta: {
      ...current.meta,
      updatedAt: now
    },
    config: {
      ...current.config,
      customFields: mergedFields
    },
    categories: mergedCategories,
    products: mergedProducts,
    movements: mergedMovements
  };
}

export function exportProductsToCsv(doc: TuInventarioDocument): string {
  const catNames = new Map(doc.categories.map((c) => [c.id, c.name]));
  const customKeys = doc.config.customFields;

  const headers = [
    'Codigo_Barras',
    'SKU',
    'Nombre',
    'Categoria',
    'Stock',
    'Stock_Minimo',
    'Unidad',
    ...(doc.config.modules.enablePrices ? ['Precio'] : []),
    ...(doc.config.modules.enableCosts ? ['Costo'] : []),
    ...(doc.config.modules.enableLocations ? ['Ubicacion'] : []),
    ...customKeys.map((cf) => cf.label)
  ];

  const escapeCsv = (val: unknown): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes('"') || str.includes(',') || str.includes(';') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = doc.products.map((p) => [
    p.barcode,
    p.sku,
    p.name,
    catNames.get(p.categoryId) || 'General',
    p.stock,
    p.minStock,
    p.unit,
    ...(doc.config.modules.enablePrices ? [p.price] : []),
    ...(doc.config.modules.enableCosts ? [p.cost] : []),
    ...(doc.config.modules.enableLocations ? [p.location] : []),
    ...customKeys.map((cf) => p.customValues[cf.key] ?? '')
  ]);

  return '\uFEFF' + [headers.map(escapeCsv).join(';'), ...rows.map((r) => r.map(escapeCsv).join(';'))].join('\r\n');
}
