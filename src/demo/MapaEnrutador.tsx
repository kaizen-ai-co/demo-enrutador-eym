import { useEffect, useRef, useState } from "react";
import type { EnrutadorContent } from "@/content/schemas";
import { cn } from "@/lib/utils";
import { fixtures, type MapaRutas, type Parada, type Vehiculo } from "./enrutador";

interface MapaEnrutadorProps {
  content: EnrutadorContent;
  paradas: Parada[];
  rutas: MapaRutas;
  filtro: string;
  modo: "plan" | "opt";
  optimizado: boolean;
  activas: Set<string>;
  cierresExtra: Set<string>;
  online: boolean;
  onSelectStop: (id: number, vehiculoId: string) => void;
}

const LIM = { latMin: 4.18, latMax: 5.62, lonMin: -74.95, lonMax: -73.7 };
const ESC = 800;

function toPx(lat: number, lon: number): [number, number] {
  return [(lon - LIM.lonMin) * ESC, (LIM.latMax - lat) * ESC];
}

function readToken(name: string): string {
  if (typeof window === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const routeCssVar: Record<Vehiculo["token"], string> = {
  "route-1": "var(--k-route-1)",
  "route-2": "var(--k-route-2)",
  "route-3": "var(--k-route-3)",
  "route-4": "var(--k-route-4)",
  "route-5": "var(--k-route-5)",
};

export default function MapaEnrutador({
  content,
  paradas,
  rutas,
  filtro,
  modo,
  optimizado,
  activas,
  cierresExtra,
  online,
  onSelectStop,
}: MapaEnrutadorProps) {
  const [usarOsm, setUsarOsm] = useState(false);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState({ w: 380, h: 420 });

  // Leaflet refs para el modo "Mapa calles (OSM)" opcional
  const osmRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const overlayRef = useRef<import("leaflet").LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);

  const paradaPorId = (id: number) => paradas.find((p) => p.id === id);
  const visibles = fixtures.vehiculos.filter((v) => filtro === "todas" || v.id === filtro);
  const esPlan = modo === "plan" || !optimizado;

  useEffect(() => {
    const el = svgContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Si pierde señal, volvemos al trazo esquemático sin red
  useEffect(() => {
    if (!online && usarOsm) setUsarOsm(false);
  }, [online, usarOsm]);

  // Montar/desmontar Leaflet solo si el usuario activa "Mapa calles"
  useEffect(() => {
    if (!usarOsm) {
      mapRef.current?.remove();
      mapRef.current = null;
      overlayRef.current = null;
      leafletRef.current = null;
      return;
    }

    let active = true;
    void import("leaflet").then((L) => {
      if (!active || !osmRef.current || mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(osmRef.current, {
        center: [4.85, -74.18],
        zoom: 9,
        zoomControl: true,
        attributionControl: false,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
      }).addTo(map);
      overlayRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
    });

    return () => {
      active = false;
      mapRef.current?.remove();
      mapRef.current = null;
      overlayRef.current = null;
      leafletRef.current = null;
    };
  }, [usarOsm]);

  // Actualizar capas de Leaflet cuando cambia filtro, modo o rutas
  useEffect(() => {
    const map = mapRef.current;
    const overlays = overlayRef.current;
    const L = leafletRef.current;
    if (!usarOsm || !map || !overlays || !L) return;

    overlays.clearLayers();

    const baseIcon = L.divIcon({
      className: "",
      html: `<div class="kaizen-depot-pin">EYM</div>`,
      iconSize: [42, 22],
      iconAnchor: [21, 11],
    });
    L.marker([fixtures.base.lat, fixtures.base.lon], { icon: baseIcon }).addTo(overlays);

    const bounds: [number, number][] = [[fixtures.base.lat, fixtures.base.lon]];

    visibles.forEach((v) => {
      const color = readToken(`--k-${v.token}`) || readToken("--k-color-primary");
      const ids = rutas[v.id] || [];
      if (!ids.length) return;
      const coords: [number, number][] = [[fixtures.base.lat, fixtures.base.lon]];
      ids.forEach((id, i) => {
        const p = paradaPorId(id);
        if (!p) return;
        coords.push([p.lat, p.lon]);
        bounds.push([p.lat, p.lon]);
        const bg = p.estado === "entregada" ? readToken("--k-color-success") : color;
        const pinIcon = L.divIcon({
          className: "",
          html: `<div class="kaizen-pin" style="width:24px;height:24px;background:${bg}">${
            p.estado === "entregada" ? "✓" : i + 1
          }</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        L.marker([p.lat, p.lon], { icon: pinIcon })
          .on("click", () => onSelectStop(p.id, v.id))
          .addTo(overlays);
      });
      coords.push([fixtures.base.lat, fixtures.base.lon]);
      L.polyline(coords, {
        color,
        weight: esPlan ? 2.5 : 3.5,
        opacity: esPlan ? 0.7 : 0.9,
        dashArray: esPlan ? "6 5" : undefined,
      }).addTo(overlays);
    });

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 12 });
    }
  }, [usarOsm, rutas, filtro, modo, optimizado, paradas]);

  // Cálculo del encuadre automático SVG (idéntico a v1)
  const pts: [number, number][] =
    filtro === "todas" ? [[fixtures.base.lat, fixtures.base.lon]] : [];
  visibles.forEach((v) =>
    (rutas[v.id] || []).forEach((id) => {
      const p = paradaPorId(id);
      if (p) pts.push([p.lat, p.lon]);
    }),
  );
  if (pts.length === 0) pts.push([fixtures.base.lat, fixtures.base.lon]);

  const xy = pts.map(([a, b]) => toPx(a, b));
  const cx0 = Math.min(...xy.map((p) => p[0]));
  const cx1 = Math.max(...xy.map((p) => p[0]));
  const cy0 = Math.min(...xy.map((p) => p[1]));
  const cy1 = Math.max(...xy.map((p) => p[1]));

  const W = boxSize.w;
  const H = boxSize.h;
  const arriba = 74;
  const abajo = 86;
  const lados = 32;
  const cw = Math.max(cx1 - cx0, 70);
  const ch = Math.max(cy1 - cy0, 70);
  const esc = Math.min((W - 2 * lados) / cw, (H - arriba - abajo) / ch);
  const w = W / esc;
  const h = H / esc;
  const x0 = (cx0 + cx1) / 2 - W / 2 / esc;
  const y0 = (cy0 + cy1) / 2 - (arriba + (H - arriba - abajo) / 2) / esc;
  const k = 1 / esc;

  const [bx, by] = toPx(4.65, -74.1);
  const [bx2, by2] = toPx(fixtures.base.lat, fixtures.base.lon);

  const munisUnicos = Array.from(new Set(paradas.map((p) => p.mun))).filter((m) =>
    Boolean(fixtures.municipios[m]),
  );

  const cierres: [number, number, string][] = [];
  if (activas.has("cierreSimijaca")) cierres.push([5.47, -73.835, content.mapa.closureLabel]);
  for (const m of cierresExtra) {
    const coords = fixtures.municipios[m];
    if (coords) cierres.push([coords[0] - 0.03, coords[1] + 0.02, content.mapa.incidentLabel]);
  }

  const latGrid: number[] = [];
  for (let la = 4.2; la <= 5.6; la += 0.1) latGrid.push(Number(la.toFixed(1)));
  const lonGrid: number[] = [];
  for (let lo = -74.9; lo <= -73.7; lo += 0.1) lonGrid.push(Number(lo.toFixed(1)));

  const latGridLines = latGrid.map((la) => ({ la, y: toPx(la, 0)[1] }));
  const lonGridLines = lonGrid.map((lo) => ({ lo, x: toPx(0, lo)[0] }));

  return (
    <div ref={svgContainerRef} className="relative h-full w-full flex-1 bg-map-bg">
      {usarOsm && online ? (
        <div ref={osmRef} aria-label={content.mapa.svgAria} className="h-full w-full" />
      ) : (
        <svg
          role="img"
          aria-label={content.mapa.svgAria}
          viewBox={`${x0} ${y0} ${w} ${h}`}
          className="block h-full w-full"
        >
          <defs>
            <marker
              id="kaizen-arrow"
              viewBox="0 0 10 10"
              refX="5"
              refY="5"
              markerWidth="4"
              markerHeight="4"
              orient="auto"
            >
              <path d="M0 0 10 5 0 10z" fill="var(--k-color-fg)" opacity="0.55" />
            </marker>
          </defs>

          <rect x={x0} y={y0} width={w} height={h} fill="var(--k-map-bg)" />

          {latGridLines.map(({ la, y }) => (
            <line
              key={la}
              x1={x0}
              x2={x0 + w}
              y1={y}
              y2={y}
              stroke="var(--k-map-line)"
              strokeWidth={k}
            />
          ))}
          {lonGridLines.map(({ lo, x }) => (
            <line
              key={lo}
              y1={y0}
              y2={y0 + h}
              x1={x}
              x2={x}
              stroke="var(--k-map-line)"
              strokeWidth={k}
            />
          ))}

          {/* Bogotá referencia */}
          <circle cx={bx} cy={by} r={26 * k} fill="var(--k-color-border)" />
          <text
            x={bx}
            y={by + 4 * k}
            textAnchor="middle"
            fill="var(--k-color-muted)"
            fontWeight={600}
            fontSize={11 * k}
          >
            {content.mapa.bogotaLabel}
          </text>

          {/* Nombres de municipios con paradas */}
          {munisUnicos.map((m) => {
            const [lat, lon] = fixtures.municipios[m];
            const [mx, my] = toPx(lat, lon);
            return (
              <text
                key={m}
                x={mx}
                y={my - 18 * k}
                textAnchor="middle"
                fill="var(--k-color-muted)"
                opacity={0.75}
                fontWeight={600}
                fontSize={10 * k}
              >
                {m}
              </text>
            );
          })}

          {/* Restricciones visibles */}
          {activas.has("zonaAzul") &&
            (() => {
              const [zx, zy] = toPx(5.022, -74.004);
              return (
                <circle
                  cx={zx}
                  cy={zy}
                  r={22 * k}
                  fill="var(--k-color-primary)"
                  fillOpacity={0.09}
                  stroke="var(--k-color-primary)"
                  strokeDasharray={`${4 * k} ${3 * k}`}
                  strokeWidth={1.5 * k}
                />
              );
            })()}

          {activas.has("camionesFusa") &&
            (() => {
              const [fx, fy] = toPx(4.337, -74.364);
              return (
                <circle
                  cx={fx}
                  cy={fy}
                  r={22 * k}
                  fill="var(--k-color-warning)"
                  fillOpacity={0.09}
                  stroke="var(--k-color-warning)"
                  strokeDasharray={`${4 * k} ${3 * k}`}
                  strokeWidth={1.5 * k}
                />
              );
            })()}

          {cierres.map(([la, lo, label], idx) => {
            const [cx, cy] = toPx(la, lo);
            return (
              <g key={`${label}-${idx}`}>
                <circle cx={cx} cy={cy} r={11 * k} fill="var(--k-color-danger)" />
                <path
                  d={`M${cx - 5 * k} ${cy - 5 * k}l${10 * k} ${10 * k}M${cx + 5 * k} ${cy - 5 * k}l${-10 * k} ${10 * k}`}
                  stroke="var(--k-color-bg)"
                  strokeWidth={2.4 * k}
                  strokeLinecap="round"
                />
                <text
                  x={cx}
                  y={cy + 24 * k}
                  textAnchor="middle"
                  fill="var(--k-color-danger)"
                  fontWeight={700}
                  fontSize={10 * k}
                >
                  {label}
                </text>
              </g>
            );
          })}

          {/* Polilíneas de ruta */}
          {visibles.map((v) => {
            const ids = rutas[v.id] || [];
            if (!ids.length) return null;
            const ptsLine = [
              [bx2, by2],
              ...ids
                .map((id) => paradaPorId(id))
                .filter((p): p is Parada => Boolean(p))
                .map((p) => toPx(p.lat, p.lon)),
              [bx2, by2],
            ];
            return (
              <polyline
                key={v.id}
                points={ptsLine.map((pt) => pt.join(",")).join(" ")}
                fill="none"
                stroke={routeCssVar[v.token]}
                strokeWidth={(esPlan ? 2.2 : 3.4) * k}
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={esPlan ? `${6 * k} ${5 * k}` : undefined}
                opacity={esPlan ? 0.75 : 1}
                markerMid="url(#kaizen-arrow)"
              />
            );
          })}

          {/* Marcadores numerados interactivos */}
          {visibles.map((v) =>
            (rutas[v.id] || []).map((id, i) => {
              const p = paradaPorId(id);
              if (!p) return null;
              const [mx, my] = toPx(p.lat, p.lon);
              const fill =
                p.estado === "entregada" ? "var(--k-color-success)" : routeCssVar[v.token];
              return (
                <g
                  key={id}
                  tabIndex={0}
                  role="button"
                  aria-label={`${v.id} ${p.cliente}, ${p.mun}`}
                  className="cursor-pointer focus:outline-none"
                  onClick={() => onSelectStop(id, v.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectStop(id, v.id);
                    }
                  }}
                >
                  <circle
                    cx={mx}
                    cy={my}
                    r={11 * k}
                    fill={fill}
                    stroke="var(--k-color-bg)"
                    strokeWidth={2 * k}
                  />
                  {p.estado === "reintento" && (
                    <circle
                      cx={mx}
                      cy={my}
                      r={15 * k}
                      fill="none"
                      stroke="var(--k-color-warning)"
                      strokeWidth={2 * k}
                      strokeDasharray={`${3 * k} ${2 * k}`}
                    />
                  )}
                  <text
                    x={mx}
                    y={my + 4 * k}
                    textAnchor="middle"
                    fill="var(--k-color-bg)"
                    fontWeight={800}
                    fontSize={11 * k}
                    pointerEvents="none"
                  >
                    {p.estado === "entregada" ? "✓" : i + 1}
                  </text>
                </g>
              );
            }),
          )}

          {/* Base Funza */}
          <g aria-label={content.mapa.baseLabel}>
            <rect
              x={bx2 - 12 * k}
              y={by2 - 12 * k}
              width={24 * k}
              height={24 * k}
              rx={6 * k}
              fill="var(--k-color-fg)"
            />
            <path
              d={`M${bx2 - 6 * k} ${by2 + 5 * k}v${-7 * k}l${6 * k} ${-4 * k} ${6 * k} ${4 * k}v${7 * k}z`}
              fill="var(--k-color-bg)"
            />
            <text
              x={bx2}
              y={by2 + 28 * k}
              textAnchor="middle"
              fill="var(--k-color-fg)"
              fontWeight={700}
              fontSize={10 * k}
            >
              {content.mapa.baseLabel}
            </text>
          </g>
        </svg>
      )}

      {/* Leyenda inferior izquierda */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-5 left-2.5 z-10 max-w-[50%] rounded-md border border-border bg-bg/90 px-2 py-1.5 text-[10px] text-muted"
      >
        <span className="block font-semibold text-fg">
          {usarOsm ? content.mapa.osmNote : content.mapa.schematicLabel}
        </span>
        <span>
          {[
            activas.has("zonaAzul") ? content.mapa.legendBlueZone : "",
            activas.has("camionesFusa") ? content.mapa.legendTrucks : "",
            activas.has("cierreSimijaca") || cierresExtra.size > 0 ? content.mapa.legendClosed : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>

      {/* Toggle Esquemático / Calles OSM (cuando está en línea) */}
      {online && (
        <button
          type="button"
          onClick={() => setUsarOsm((v) => !v)}
          className={cn(
            "absolute right-2.5 bottom-16 z-10 min-h-8 rounded-full border border-border bg-bg px-2.5 text-[11px] font-bold text-fg shadow-sm hover:bg-surface",
          )}
        >
          {usarOsm ? content.mapa.modeSvgToggle : content.mapa.modeOsmToggle}
        </button>
      )}
    </div>
  );
}
