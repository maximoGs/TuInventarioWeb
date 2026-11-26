import { useEffect, useRef } from 'react';
import { BarcodeFormatType, ScannerConfig } from '../types/inventory';

export interface ScanMetrics {
  rawCode: string;
  cleanCode: string;
  charCount: number;
  totalDurationMs: number;
  avgInterKeyMs: number;
  maxObservedGapMs: number;
  terminatorUsed: string;
}

/** Calcula el dígito verificador oficial GS1 para un código EAN-13 a partir de 12 dígitos */
export function computeEan13CheckDigit(twelveDigits: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(twelveDigits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}

export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return computeEan13CheckDigit(code.slice(0, 12)) === code[12];
}

export function isValidEan8(code: string): boolean {
  if (!/^\d{8}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const digit = Number(code[i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  const mod = sum % 10;
  const check = mod === 0 ? 0 : 10 - mod;
  return String(check) === code[7];
}

/** Genera un código EAN-13 interno válido (prefijo 200 de uso interno en comercios) */
export function generateInternalEan13(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    const randomNine = String(Math.floor(100000000 + Math.random() * 900000000));
    const twelve = `200${randomNine}`;
    const full = `${twelve}${computeEan13CheckDigit(twelve)}`;
    if (!existingCodes.has(full)) return full;
  }
  const fallbackTwelve = `200${Date.now().toString().slice(-9)}`;
  return `${fallbackTwelve}${computeEan13CheckDigit(fallbackTwelve)}`;
}

/** Genera un código CODE128 limpio y corto para etiquetas internas */
export function generateInternalCode128(existingCodes: Set<string>, prefix = 'ART'): string {
  const cleanPrefix = prefix.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 4) || 'ART';
  for (let i = 0; i < 100; i++) {
    const num = String(Math.floor(10000 + Math.random() * 90000));
    const candidate = `${cleanPrefix}-${num}`;
    if (!existingCodes.has(candidate.toLowerCase())) return candidate;
  }
  return `${cleanPrefix}-${Date.now().toString().slice(-6)}`;
}

/** Determina el formato óptimo y seguro para renderizar sin errores en JsBarcode */
export function resolveSafeBarcodeFormat(value: string, preferred?: BarcodeFormatType): BarcodeFormatType {
  const clean = value.trim();
  if (preferred === 'EAN13' && isValidEan13(clean)) return 'EAN13';
  if (preferred === 'EAN8' && isValidEan8(clean)) return 'EAN8';
  if (!preferred && isValidEan13(clean)) return 'EAN13';
  if (!preferred && isValidEan8(clean)) return 'EAN8';
  if (preferred === 'CODE39' && /^[0-9A-Z\-. $/+%]+$/.test(clean)) return 'CODE39';
  return 'CODE128';
}

export function cleanScannedBarcode(raw: string, config: ScannerConfig): string {
  let code = raw.trim();
  if (config.stripPrefix && code.startsWith(config.stripPrefix)) {
    code = code.slice(config.stripPrefix.length);
  }
  if (config.stripSuffix && code.endsWith(config.stripSuffix)) {
    code = code.slice(0, code.length - config.stripSuffix.length);
  }
  return code.trim();
}

/**
 * Hook global de escucha para Pistolas Lectoras de Código de Barras (HID Teclado USB / Bluetooth).
 * Distingue automáticamente entre la escritura humana y las ráfagas rápidas de una pistola lectora
 * en cualquier pantalla sin requerir hacer clic previo en un campo de texto.
 */
export function useGlobalBarcodeScanner(
  config: ScannerConfig,
  onScan: (code: string, metrics: ScanMetrics) => void,
  active = true
) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const bufferRef = useRef<{
    chars: string[];
    timestamps: number[];
  }>({ chars: [], timestamps: [] });

  useEffect(() => {
    if (!active || !config.enabledGlobally) return;

    const resetBuffer = () => {
      bufferRef.current = { chars: [], timestamps: [] };
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignorar combinaciones con Ctrl, Alt o Meta
      if (e.ctrlKey || e.altKey || e.metaKey) {
        resetBuffer();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isDedicatedScannerInput = target?.getAttribute?.('data-scanner-input') === 'true';
      const isEditableInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Si el usuario está escribiendo dentro de un formulario común (no el buscador de escáner),
      // no interceptamos para no interferir con la edición manual de nombres, precios o notas.
      if (isEditableInput && !isDedicatedScannerInput) {
        resetBuffer();
        return;
      }

      // Si está dentro del input dedicado del escáner, dejamos que su propio onKeyDown maneje Enter
      // para evitar lecturas duplicadas.
      if (isDedicatedScannerInput) {
        resetBuffer();
        return;
      }

      const now = performance.now();
      const buf = bufferRef.current;
      const lastTime = buf.timestamps.length > 0 ? buf.timestamps[buf.timestamps.length - 1] : null;
      const gap = lastTime !== null ? now - lastTime : 0;

      // Si pasó más tiempo que el umbral permitido de pistola lectora, reiniciamos el buffer
      const allowedGap = Math.max(config.maxInterKeyMs, 20);
      if (lastTime !== null && gap > allowedGap * 1.8) {
        resetBuffer();
      }

      const isTerminator =
        (e.key === 'Enter' && config.terminators.includes('Enter')) ||
        (e.key === 'Tab' && config.terminators.includes('Tab'));

      if (isTerminator) {
        if (bufferRef.current.chars.length >= config.minBarcodeLength) {
          const rawCode = bufferRef.current.chars.join('');
          const ts = bufferRef.current.timestamps;
          const totalDurationMs = ts.length > 1 ? ts[ts.length - 1] - ts[0] : 0;
          let maxGap = 0;
          for (let i = 1; i < ts.length; i++) {
            maxGap = Math.max(maxGap, ts[i] - ts[i - 1]);
          }
          const avgInterKeyMs = ts.length > 1 ? totalDurationMs / (ts.length - 1) : 0;

          // Validar que realmente fue una ráfaga rápida de pistola
          if (avgInterKeyMs <= allowedGap) {
            e.preventDefault();
            e.stopPropagation();
            const cleanCode = cleanScannedBarcode(rawCode, config);
            resetBuffer();
            if (cleanCode.length >= config.minBarcodeLength) {
              onScanRef.current(cleanCode, {
                rawCode,
                cleanCode,
                charCount: rawCode.length,
                totalDurationMs: Math.round(totalDurationMs),
                avgInterKeyMs: Math.round(avgInterKeyMs * 10) / 10,
                maxObservedGapMs: Math.round(maxGap),
                terminatorUsed: e.key
              });
            }
            return;
          }
        }
        resetBuffer();
        return;
      }

      // Capturar caracteres imprimibles individuales
      if (e.key.length === 1) {
        bufferRef.current.chars.push(e.key);
        bufferRef.current.timestamps.push(now);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    active,
    config.enabledGlobally,
    config.maxInterKeyMs,
    config.minBarcodeLength,
    config.stripPrefix,
    config.stripSuffix,
    config.terminators
  ]);
}
