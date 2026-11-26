# TuInventarioWeb

> **Acceso Público en Vivo:** [https://maximogs.github.io/TuInventarioWeb/](https://maximogs.github.io/TuInventarioWeb/)

Sistema de **inventario, stock, despacho e impresión térmica** diseñado bajo una filosofía **100% Local-First y de Acceso Público**:

- **Sin servidores ni cuentas obligatorias**: cualquier usuario puede abrir la web pública y operar de inmediato; todos sus datos viven únicamente en la **caché local persistente de su navegador** (`IndexedDB` + espejo en `localStorage` + `Service Worker` PWA offline).
- **Todo estructurado desde un único `.json` maestro**: productos, stock, historial Kardex, categorías, campos personalizados, calibración de pistolas lectoras y plantillas de etiquetas/tickets viajan juntos en un archivo `.json` limpio, validado con hash `SHA-256` y opcionalmente cifrable con contraseña (`AES-256-GCM`).
- **Adaptable a Pistolas de Códigos de Barras (USB / Bluetooth HID)**: escucha global sin necesidad de hacer clic en buscadores, auto-calibrador en vivo de velocidad (`ms/tecla`), soporte `EAN-13` / `CODE-128` y alta rápida al detectar códigos nuevos.
- **Adaptable a Impresoras Térmicas**:
  - **Etiquetas adhesivas de código de barras** (`50×25 mm`, `40×30 mm`, `60×40 mm`, `32×20 mm` o medida personalizada en `mm` y múltiples columnas) con SVG vectorial `crispEdges` nítido para cabezales de 203/300 DPI.
  - **Tickets y comprobantes de rollo continuo (`58mm` y `80mm`)** mediante motor CSS `@page` sin márgenes y soporte directo **ESC/POS vía WebSerial (USB)**.

## Desarrollo Local y Despliegue

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo
npm run dev

# Compilar versión para GitHub Pages (/TuInventarioWeb/)
npm run build:gh-pages
```

## Apoyo al Proyecto

Esta es una herramienta libre, abierta y sin suscripciones. Si aporta valor a tu comercio o emprendimiento, puedes impulsar el desarrollo de nuevas soluciones libres mediante donación voluntaria al alias **`el.mistico`**.
