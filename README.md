# demo-enrutador-eym

Demo interactiva con datos ficticios del **Enrutador Kaizen para Jorge (EYM)**, construida siguiendo el flujo de `kaizen-web-starter` (Astro 7 + Tailwind CSS 4 + React 19 + Zod + Leaflet).

## Arrancar en local

```powershell
npm install
npm run dev
```

Abre `http://localhost:4321/`.

## Verificaciones de calidad Kaizen

- `npm run check` → `astro check` + `eslint` (incluye `jsx-a11y`) + `contrast` + `licencias` + `build` + `links`.
- `npm run shots` → capturas en `390px` (móvil) y `1440px` (escritorio) en `screenshots/` verificando que no haya scroll horizontal.
- `npm run og` → regenera `public/og-default.png` con los tokens de `src/styles/tokens.css`.

## Guion de presentación

Revisa [docs/guion-duvan.md](docs/guion-duvan.md) para el recorrido de 5 pasos con Jorge (EYM) y [docs/calidad.md](docs/calidad.md) para los criterios de entrega.
