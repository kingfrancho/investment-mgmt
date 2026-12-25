# Mis Inversiones

PWA personal para gestionar patrimonio de forma agregada. Se instala en el iPhone desde Safari y no necesita servidor ni build.

- **Global**: patrimonio neto, distribución por clase de activo, evolución mensual, activos y deudas. Acciones e inmuebles se calculan solos desde sus pestañas.
- **Inmuebles**:
  - *Mes a mes*: cobrado/pendiente con un toque, gastos fijos y puntuales, neto, YTD y mapa de cobros del año.
  - *Propiedades*: valor, equity, rentabilidad bruta/neta y cash flow.
  - *Oportunidades*: tesis de inversión, búsquedas filtradas en Idealista, Fotocasa y pisos.com, y analizador de anuncios con puntuación frente a la tesis.
- **Acciones**: cartera con cotizaciones (Finnhub), alertas por movimiento diario y precio objetivo, ideas con precio de entrada, e importación desde Claude en JSON.

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub (puede ser privado si tienes GitHub Pro; si no, público: los datos **no** se suben, viven en tu iPhone).
2. Sube esta carpeta:
   ```bash
   git remote add origin https://github.com/kingfrancho/investment-mgmt.git
   git push -u origin main
   ```
3. En GitHub: Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.
4. Abre `https://kingfrancho.github.io/investment-mgmt/` en Safari → Compartir → **Añadir a pantalla de inicio**.

## Configuración

- **Cotizaciones**: crea una API key gratuita en https://finnhub.io/register y pégala en Ajustes (rueda arriba a la derecha).
- **Tipos de cambio**: se actualizan solos (BCE vía frankfurter.app).
- **Copia de seguridad**: Ajustes → Exportar copia (JSON). Guárdala en iCloud Drive.

## Desarrollo local

```bash
python3 -m http.server 8000   # y abre http://localhost:8000
```

Estructura (todo en la raíz para poder subirlo desde el móvil): `app.js` (vistas y acciones), `store.js` (datos y persistencia), `realestate.js` (cálculos inmobiliarios y portales), `market.js` (cotizaciones y alertas), `charts.js` (gráficos SVG), `ui.js` (formularios y utilidades), `styles.css`.
