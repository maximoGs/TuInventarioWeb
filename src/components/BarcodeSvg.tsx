import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { BarcodeFormatType } from '../types/inventory';
import { resolveSafeBarcodeFormat } from '../lib/barcode';

interface BarcodeSvgProps {
  value: string;
  format?: BarcodeFormatType;
  width?: number;
  height?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  format,
  width = 1.6,
  height = 40,
  fontSize = 12,
  displayValue = true,
  className = ''
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const safeValue = value.trim() || '000000';

  useEffect(() => {
    if (!svgRef.current) return;
    const resolvedFormat = resolveSafeBarcodeFormat(safeValue, format);

    try {
      JsBarcode(svgRef.current, safeValue, {
        format: resolvedFormat,
        width,
        height,
        displayValue,
        font: 'monospace',
        fontOptions: 'bold',
        fontSize,
        textMargin: 2,
        margin: 4,
        background: '#ffffff',
        lineColor: '#000000'
      });
      // Asegurar bordes nítidos sin suavizado gris en cabezales térmicos de 203/300 DPI
      svgRef.current.setAttribute('shape-rendering', 'crispEdges');
    } catch {
      try {
        JsBarcode(svgRef.current, safeValue, {
          format: 'CODE128',
          width,
          height,
          displayValue,
          font: 'monospace',
          fontOptions: 'bold',
          fontSize,
          textMargin: 2,
          margin: 4,
          background: '#ffffff',
          lineColor: '#000000'
        });
        svgRef.current.setAttribute('shape-rendering', 'crispEdges');
      } catch {
        // Valor vacío o no soportado
      }
    }
  }, [safeValue, format, width, height, fontSize, displayValue]);

  return <svg ref={svgRef} className={`max-w-full h-auto ${className}`} />;
};
