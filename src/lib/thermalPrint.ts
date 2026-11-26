import JsBarcode from 'jsbarcode';
import {
  AppConfig,
  Product,
  StockMovement,
  ThermalLabelConfig,
  ThermalTicketConfig
} from '../types/inventory';
import { resolveSafeBarcodeFormat } from './barcode';

export interface LabelPrintJobItem {
  product: Product;
  copies: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatMoney(amount: number, config: AppConfig): string {
  const decimals = config.business.decimals ?? 2;
  return `${config.business.currencySymbol}${amount.toLocaleString('es-AR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
}

function createBarcodeSvgMarkup(
  value: string,
  preferredFormat: Product['barcodeFormat'],
  lineWidth: number,
  heightPx: number,
  fontSizePx: number
): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const clean = value.trim() || '000000';
  const format = resolveSafeBarcodeFormat(clean, preferredFormat);

  try {
    JsBarcode(svg, clean, {
      format,
      width: lineWidth,
      height: heightPx,
      displayValue: true,
      font: 'monospace',
      fontOptions: 'bold',
      fontSize: fontSizePx,
      textMargin: 1,
      margin: 2,
      background: '#ffffff',
      lineColor: '#000000'
    });
  } catch {
    JsBarcode(svg, clean, {
      format: 'CODE128',
      width: lineWidth,
      height: heightPx,
      displayValue: true,
      font: 'monospace',
      fontOptions: 'bold',
      fontSize: fontSizePx,
      textMargin: 1,
      margin: 2,
      background: '#ffffff',
      lineColor: '#000000'
    });
  }

  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.style.maxWidth = '100%';
  svg.style.height = 'auto';
  svg.style.display = 'block';
  svg.style.margin = '0 auto';
  return svg.outerHTML;
}

function ensurePrintPortal(): HTMLElement {
  let portal = document.getElementById('thermal-print-portal');
  if (!portal) {
    portal = document.createElement('div');
    portal.id = 'thermal-print-portal';
    document.body.appendChild(portal);
  }
  return portal;
}

function injectDynamicPageStyle(css: string): void {
  let styleEl = document.getElementById('thermal-dynamic-page-style') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'thermal-dynamic-page-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = css;
}

/**
 * Imprime etiquetas térmicas adhesivas (Zebra, Xprinter, Brother, Bixolon, etc.)
 * configurando @page al milímetro exacto para evitar desplazamientos del rollo.
 */
export function printThermalLabels(
  items: LabelPrintJobItem[],
  config: AppConfig,
  overrideLabel?: Partial<ThermalLabelConfig>
): void {
  const labelCfg: ThermalLabelConfig = {
    ...config.thermal.label,
    ...overrideLabel
  };

  const expanded: Product[] = [];
  for (const item of items) {
    const count = Math.max(1, Math.min(500, Math.round(item.copies)));
    for (let i = 0; i < count; i++) {
      expanded.push(item.product);
    }
  }
  if (expanded.length === 0) return;

  const cols = labelCfg.columns || 1;
  const rowWidthMm = labelCfg.widthMm * cols + labelCfg.gapMm * (cols - 1);
  const rowHeightMm = labelCfg.heightMm;

  injectDynamicPageStyle(`
    @media print {
      @page {
        size: ${rowWidthMm}mm ${rowHeightMm}mm;
        margin: 0mm;
      }
    }
  `);

  const customFieldDef = labelCfg.customFieldKey
    ? config.customFields.find((f) => f.key === labelCfg.customFieldKey)
    : undefined;

  // Agrupar en filas según cantidad de columnas del rollo
  const rowsHtml: string[] = [];
  for (let i = 0; i < expanded.length; i += cols) {
    const slice = expanded.slice(i, i + cols);
    const cellsHtml = slice
      .map((prod) => {
        const customVal =
          customFieldDef && prod.customValues[customFieldDef.key] !== undefined && prod.customValues[customFieldDef.key] !== ''
            ? `${escapeHtml(customFieldDef.label)}: ${escapeHtml(String(prod.customValues[customFieldDef.key]))}`
            : '';

        const metaParts: string[] = [];
        if (labelCfg.showSku && prod.sku) metaParts.push(`SKU: ${escapeHtml(prod.sku)}`);
        if (customVal) metaParts.push(customVal);

        const barcodeMarkup = createBarcodeSvgMarkup(
          prod.barcode,
          prod.barcodeFormat,
          labelCfg.barcodeLineWidth,
          labelCfg.barcodeHeightPx,
          Math.max(9, labelCfg.fontSizePx - 1)
        );

        return `
          <div style="
            width: ${labelCfg.widthMm}mm;
            height: ${labelCfg.heightMm}mm;
            box-sizing: border-box;
            padding: 1.5mm 2mm;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            align-items: center;
            text-align: center;
            overflow: hidden;
            font-family: Arial, Helvetica, sans-serif;
            color: #000000;
            background: #ffffff;
          ">
            ${
              labelCfg.showBusinessName
                ? `<div style="font-size: ${Math.max(7, labelCfg.fontSizePx - 3)}px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(config.business.name)}</div>`
                : ''
            }
            ${
              labelCfg.showProductName
                ? `<div style="font-size: ${labelCfg.fontSizePx}px; font-weight: 800; line-height: 1.12; max-height: 2.25em; overflow: hidden; width: 100%;">${escapeHtml(prod.name)}</div>`
                : ''
            }
            ${
              metaParts.length > 0
                ? `<div style="font-size: ${Math.max(8, labelCfg.fontSizePx - 2)}px; font-weight: 600; width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${metaParts.join(' · ')}</div>`
                : ''
            }
            <div style="width: 100%; flex: 1; display: flex; align-items: center; justify-content: center; overflow: hidden;">
              ${barcodeMarkup}
            </div>
            ${
              labelCfg.showPrice && config.modules.enablePrices
                ? `<div style="font-size: ${labelCfg.fontSizePx + 3}px; font-weight: 900; font-family: monospace; line-height: 1;">${escapeHtml(formatMoney(prod.price, config))}</div>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    rowsHtml.push(`
      <div class="thermal-page-break" style="
        width: ${rowWidthMm}mm;
        height: ${rowHeightMm}mm;
        display: flex;
        flex-direction: row;
        gap: ${labelCfg.gapMm}mm;
        background: #ffffff;
      ">
        ${cellsHtml}
      </div>
    `);
  }

  const portal = ensurePrintPortal();
  portal.innerHTML = rowsHtml.join('');

  setTimeout(() => {
    window.print();
  }, 80);
}

/**
 * Imprime un Ticket / Comprobante / Remito Térmico en rollo continuo de 58mm u 80mm.
 */
export function printThermalTicket(
  movement: StockMovement,
  config: AppConfig,
  overrideTicket?: Partial<ThermalTicketConfig>
): void {
  const ticketCfg: ThermalTicketConfig = {
    ...config.thermal.ticket,
    ...overrideTicket
  };

  const widthMm = ticketCfg.widthMm;
  const printableInnerMm = widthMm === 58 ? 48 : 72;

  injectDynamicPageStyle(`
    @media print {
      @page {
        size: ${widthMm}mm auto;
        margin: 0mm;
      }
    }
  `);

  const typeLabel =
    movement.type === 'out'
      ? 'COMPROBANTE DE SALIDA'
      : movement.type === 'in'
        ? 'REMITO DE ENTRADA'
        : 'AJUSTE DE INVENTARIO';

  const showPrices = ticketCfg.showPricesOnReceipt && config.modules.enablePrices && movement.type === 'out';
  const dateFormatted = new Date(movement.createdAt).toLocaleString('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short'
  });

  const barcodeMarkup = ticketCfg.showBarcodeOnReceipt
    ? createBarcodeSvgMarkup(movement.folio, 'CODE128', 1.4, 30, 10)
    : '';

  const itemsRowsHtml = movement.items
    .map((item) => {
      const sign = movement.type === 'in' ? '+' : movement.type === 'out' ? '-' : item.delta >= 0 ? '+' : '';
      return `
        <div style="padding: 1.5mm 0; border-bottom: 1px dashed #000;">
          <div style="font-weight: 700;">${escapeHtml(item.productName)}</div>
          <div style="display: flex; justify-content: space-between; font-size: ${Math.max(8, ticketCfg.fontSizePt - 1)}pt;">
            <span>${escapeHtml(item.barcode)}</span>
            <span>
              ${
                showPrices
                  ? `${item.quantity} ${escapeHtml(item.unit)} x ${escapeHtml(formatMoney(item.unitPrice, config))} = <strong>${escapeHtml(formatMoney(item.subtotal, config))}</strong>`
                  : `Cant: <strong>${sign}${movement.type === 'adjust' ? item.delta : item.quantity} ${escapeHtml(item.unit)}</strong> (Stock: ${item.newStock})`
              }
            </span>
          </div>
        </div>
      `;
    })
    .join('');

  const html = `
    <div style="
      width: ${printableInnerMm}mm;
      margin: 0 auto;
      padding: 3mm 1.5mm 6mm 1.5mm;
      font-family: 'Courier New', Courier, monospace;
      font-size: ${ticketCfg.fontSizePt}pt;
      line-height: 1.25;
      color: #000000;
      background: #ffffff;
    ">
      ${
        ticketCfg.showBusinessHeader
          ? `
            <div style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 2mm; margin-bottom: 2mm;">
              <div style="font-size: ${ticketCfg.fontSizePt + 3}pt; font-weight: 900; text-transform: uppercase;">${escapeHtml(config.business.name)}</div>
              ${config.business.subtitle ? `<div>${escapeHtml(config.business.subtitle)}</div>` : ''}
              ${config.business.taxId ? `<div>ID Fiscal: ${escapeHtml(config.business.taxId)}</div>` : ''}
              ${config.business.address ? `<div>${escapeHtml(config.business.address)}</div>` : ''}
              ${config.business.phone ? `<div>Tel: ${escapeHtml(config.business.phone)}</div>` : ''}
            </div>
          `
          : ''
      }

      <div style="margin-bottom: 2mm; border-bottom: 1px dashed #000; padding-bottom: 1.5mm;">
        <div style="font-weight: 900; text-align: center;">${typeLabel}</div>
        <div>Folio: <strong>${escapeHtml(movement.folio)}</strong></div>
        <div>Fecha: ${escapeHtml(dateFormatted)}</div>
        <div>Motivo: ${escapeHtml(movement.reason)}</div>
        ${movement.note ? `<div>Nota: ${escapeHtml(movement.note)}</div>` : ''}
      </div>

      <div>
        ${itemsRowsHtml}
      </div>

      <div style="margin-top: 2.5mm; padding-top: 1.5mm; border-top: 2px solid #000;">
        <div style="display: flex; justify-content: space-between; font-weight: 700;">
          <span>ÍTEMS / UNIDADES:</span>
          <span>${movement.items.length} / ${movement.totalUnits}</span>
        </div>
        ${
          showPrices
            ? `
              <div style="display: flex; justify-content: space-between; font-size: ${ticketCfg.fontSizePt + 3}pt; font-weight: 900; margin-top: 1mm;">
                <span>TOTAL:</span>
                <span>${escapeHtml(formatMoney(movement.totalAmount, config))}</span>
              </div>
            `
            : ''
        }
      </div>

      ${
        barcodeMarkup
          ? `<div style="margin-top: 3mm; text-align: center;">${barcodeMarkup}</div>`
          : ''
      }

      ${
        config.business.receiptFooter
          ? `<div style="margin-top: 3mm; text-align: center; font-size: ${Math.max(8, ticketCfg.fontSizePt - 1)}pt;">${escapeHtml(config.business.receiptFooter)}</div>`
          : ''
      }
    </div>
  `;

  const portal = ensurePrintPortal();
  portal.innerHTML = html;

  setTimeout(() => {
    window.print();
  }, 80);
}

// =========================================================================
// IMPRESIÓN DIRECTA ESC/POS VÍA WEBSERIAL (USB / Bluetooth Serial)
// Envía comandos nativos ESC/POS (inicialización, negrita, corte de papel)
// a tiqueteadoras térmicas POS-58 / POS-80 directamente desde el navegador.
// =========================================================================
function stripAccentsAscii(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function padLine(left: string, right: string, width: number): string {
  const cleanLeft = stripAccentsAscii(left);
  const cleanRight = stripAccentsAscii(right);
  const space = width - cleanLeft.length - cleanRight.length;
  if (space >= 1) {
    return cleanLeft + ' '.repeat(space) + cleanRight;
  }
  const truncatedLeft = cleanLeft.slice(0, Math.max(1, width - cleanRight.length - 1));
  return truncatedLeft + ' ' + cleanRight;
}

export function supportsWebSerialEscPos(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.serial);
}

export async function printEscPosTicketViaSerial(
  movement: StockMovement,
  config: AppConfig
): Promise<void> {
  if (!navigator.serial) {
    throw new Error('Tu navegador no soporta WebSerial (usa Chrome o Edge en escritorio).');
  }

  const ticketCfg = config.thermal.ticket;
  const cols = ticketCfg.widthMm === 58 ? 32 : 48;
  const divider = '-'.repeat(cols);
  const encoder = new TextEncoder();
  const chunks: number[] = [];

  const pushBytes = (...bytes: number[]) => chunks.push(...bytes);
  const pushLine = (text = '') => {
    const ascii = stripAccentsAscii(text).slice(0, cols);
    chunks.push(...Array.from(encoder.encode(ascii + '\n')));
  };

  // ESC @ (Inicializar impresora)
  pushBytes(0x1b, 0x40);

  // Centrar (ESC a 1) + Negrita ON (ESC E 1)
  pushBytes(0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01);
  pushLine(config.business.name.toUpperCase());
  pushBytes(0x1b, 0x45, 0x00); // Negrita OFF
  if (config.business.subtitle) pushLine(config.business.subtitle);
  if (config.business.phone) pushLine(`Tel: ${config.business.phone}`);
  pushLine(divider);

  // Alinear a la izquierda (ESC a 0)
  pushBytes(0x1b, 0x61, 0x00);
  const typeTitle =
    movement.type === 'out' ? 'SALIDA / VENTA' : movement.type === 'in' ? 'ENTRADA STOCK' : 'AJUSTE STOCK';
  pushLine(`TIPO: ${typeTitle}`);
  pushLine(`FOLIO: ${movement.folio}`);
  pushLine(`FECHA: ${new Date(movement.createdAt).toLocaleString('es-AR')}`);
  pushLine(`MOTIVO: ${movement.reason}`);
  pushLine(divider);

  const showPrices = ticketCfg.showPricesOnReceipt && config.modules.enablePrices && movement.type === 'out';

  for (const item of movement.items) {
    pushLine(item.productName);
    if (showPrices) {
      pushLine(
        padLine(
          `  ${item.quantity} ${item.unit} x ${formatMoney(item.unitPrice, config)}`,
          formatMoney(item.subtotal, config),
          cols
        )
      );
    } else {
      const sign = item.delta >= 0 ? '+' : '';
      pushLine(padLine(`  ${item.barcode}`, `${sign}${item.delta} ${item.unit}`, cols));
    }
  }

  pushLine(divider);
  pushBytes(0x1b, 0x45, 0x01);
  pushLine(padLine('UNIDADES:', String(movement.totalUnits), cols));
  if (showPrices) {
    pushLine(padLine('TOTAL:', formatMoney(movement.totalAmount, config), cols));
  }
  pushBytes(0x1b, 0x45, 0x00);

  if (config.business.receiptFooter) {
    pushLine('');
    pushBytes(0x1b, 0x61, 0x01);
    pushLine(config.business.receiptFooter);
  }

  // Avance de papel configurable + Corte parcial GS V 66 0
  for (let i = 0; i < (ticketCfg.cutFeedLines || 4); i++) {
    pushLine('');
  }
  pushBytes(0x1d, 0x56, 0x42, 0x00);

  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: ticketCfg.serialBaudRate || 9600 });
  try {
    const writer = port.writable?.getWriter();
    if (!writer) throw new Error('No se pudo abrir el canal de escritura de la impresora.');
    await writer.write(new Uint8Array(chunks));
    writer.releaseLock();
  } finally {
    await port.close();
  }
}
