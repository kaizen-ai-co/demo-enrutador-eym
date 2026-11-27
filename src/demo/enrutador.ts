import rawFixtures from "./fixtures/cundinamarca.json";

export type EstadoParada = "pendiente" | "entregada" | "reintento";

export interface Vehiculo {
  id: string;
  nombre: string;
  zona: string;
  placa: string;
  hub: [number, number];
  token: "route-1" | "route-2" | "route-3" | "route-4" | "route-5";
  semanal: boolean;
}

export interface Restriccion {
  id: string;
  nombre: string;
  det: string;
  activa: boolean;
}

export interface AlertaMovilidad {
  id: string;
  fuente: string;
  titulo: string;
  det: string;
  mun: string | null;
  restrId: string | null;
  cierreMun: string | null;
}

export interface Parada {
  id: number;
  cliente: string;
  dir: string;
  mun: string;
  lat: number;
  lon: number;
  dif: number;
  guias: number;
  win: [number, number] | null;
  fusaCentro: boolean;
  zonaAzul: boolean;
  planVeh: string;
  homonimo: string[] | null;
  estado: EstadoParada;
  reintento: number | null;
}

export interface Llegada {
  id: number;
  eta: number;
  atraso: number;
}

export interface SimResult {
  llegadas: Llegada[];
  km: number;
  fin: number;
  min: number;
  tarde: number;
  espera: number;
  fueraVentana: number;
}

export type MapaRutas = Record<string, number[]>;

interface RawExampleStop {
  id: number;
  cliente: string;
  dir: string;
  mun: string;
  guias: number;
  win: [number, number] | null;
  fusaCentro: boolean;
  zonaAzul: boolean;
  planVeh: string;
}

export const fixtures = rawFixtures as unknown as {
  base: { nombre: string; lat: number; lon: number };
  capacidadPorVehiculo: number;
  servicioMin: number;
  inicioMin: number;
  semanalMunicipios: string[];
  municipios: Record<string, [number, number, number]>;
  homonimos: Record<string, string[]>;
  vehiculos: Vehiculo[];
  ordenPlanilla: Record<string, number[]>;
  restricciones: Restriccion[];
  alertas: AlertaMovilidad[];
  ejemplo: RawExampleStop[];
};

export const SEMANAL = new Set(fixtures.semanalMunicipios);
export const CAPACIDAD = fixtures.capacidadPorVehiculo;
export const SERVICIO = fixtures.servicioMin;
export const INICIO = fixtures.inicioMin;

let semillaId = 100;

export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function hora(m: number): string {
  const rounded = Math.round(m);
  let h = Math.floor(rounded / 60);
  const mm = rounded % 60;
  const ap = h >= 12 ? "p. m." : "a. m.";
  h = ((h + 11) % 12) + 1;
  return `${h}:${String(mm).padStart(2, "0")} ${ap}`;
}

export function dur(m: number): string {
  const rounded = Math.round(m);
  const h = Math.floor(rounded / 60);
  const mm = rounded % 60;
  return h ? `${h} h ${mm} min` : `${mm} min`;
}

export function km(x: number): string {
  return `${Math.round(x)} km`;
}

function hashNum(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

export function jitter(lat: number, lon: number, clave: string): [number, number] {
  const h = hashNum(clave);
  return [lat + ((h % 97) / 97 - 0.5) * 0.012, lon + (((h >> 7) % 89) / 89 - 0.5) * 0.012];
}

export function hav(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const toR = Math.PI / 180;
  const dLa = (b.lat - a.lat) * toR;
  const dLo = (b.lon - a.lon) * toR;
  const x =
    Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function crearParada(o: {
  id?: number;
  cliente: string;
  dir: string;
  mun: string;
  lat?: number;
  lon?: number;
  guias?: number;
  win?: [number, number] | null;
  fusaCentro?: boolean;
  zonaAzul?: boolean;
  planVeh?: string;
}): Parada {
  const m = fixtures.municipios[o.mun];
  const [lat, lon] =
    o.lat != null && o.lon != null ? [o.lat, o.lon] : jitter(m[0], m[1], o.cliente + o.dir);
  return {
    id: o.id ?? ++semillaId,
    cliente: o.cliente,
    dir: o.dir,
    mun: o.mun,
    lat,
    lon,
    dif: m ? m[2] : 1.1,
    guias: o.guias || 2,
    win: o.win || null,
    fusaCentro: Boolean(o.fusaCentro),
    zonaAzul: Boolean(o.zonaAzul),
    planVeh: o.planVeh || "V3",
    homonimo: fixtures.homonimos[o.mun] ?? null,
    estado: "pendiente",
    reintento: null,
  };
}

export function crearParadasEjemplo(): Parada[] {
  return fixtures.ejemplo.map((r) =>
    crearParada({
      id: r.id,
      cliente: r.cliente,
      dir: r.dir,
      mun: r.mun,
      guias: r.guias,
      win: r.win,
      fusaCentro: r.fusaCentro,
      zonaAzul: r.zonaAzul,
      planVeh: r.planVeh,
    }),
  );
}

export function buscarMunicipio(texto: string): string | null {
  const t = norm(texto);
  const nombres = Object.keys(fixtures.municipios).sort((a, b) => b.length - a.length);
  for (const n of nombres) {
    if (t.endsWith(norm(n)) || t.includes(`, ${norm(n)}`)) return n;
  }
  for (const n of nombres) {
    if (t.includes(norm(n))) return n;
  }
  return null;
}

export function interpretarLineas(
  lineas: string[],
  existingCount: number,
): { nuevas: Parada[]; errores: string[] } {
  const nuevas: Parada[] = [];
  const errores: string[] = [];

  lineas.forEach((raw, i) => {
    const l = raw.trim();
    if (!l) return;
    const coord = l.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    const partes = l.split("|").map((s) => s.trim());
    const cliente = partes.length > 1 ? partes[0] : `Parada ${existingCount + nuevas.length + 1}`;
    const guias = parseInt(partes[2] ?? "", 10) || 2;

    if (coord) {
      const lat = Number(coord[1]);
      const lon = Number(coord[2]);
      if (lat < 3.7 || lat > 5.85 || lon < -74.95 || lon > -73.0) {
        errores.push(`Línea ${i + 1}: las coordenadas quedan fuera de Cundinamarca.`);
        return;
      }
      let cercano = "Funza";
      let dm = Infinity;
      for (const [n, [a, b]] of Object.entries(fixtures.municipios)) {
        const d = hav({ lat, lon }, { lat: a, lon: b });
        if (d < dm) {
          dm = d;
          cercano = n;
        }
      }
      nuevas.push(crearParada({ cliente, dir: `${lat}, ${lon}`, mun: cercano, lat, lon, guias }));
      return;
    }

    const dirTxt = partes.length > 1 ? partes[1] : partes[0];
    const mun = buscarMunicipio(dirTxt);
    if (!mun) {
      errores.push(`Línea ${i + 1}: no encontramos el municipio de «${dirTxt}» en Cundinamarca.`);
      return;
    }
    const escapedMun = mun.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const dir = dirTxt.replace(new RegExp(`,?\\s*${escapedMun}\\s*$`, "i"), "").trim() || dirTxt;
    nuevas.push(crearParada({ cliente, dir, mun, guias }));
  });

  return { nuevas, errores };
}

export interface MotorContext {
  paradaPorId: (id: number) => Parada | undefined;
  activas: Set<string>;
  cierresExtra: Set<string>;
}

export function tramo(
  a: { lat: number; lon: number; dif?: number; mun?: string },
  b: { lat: number; lon: number; dif?: number; mun?: string },
  ctx: Pick<MotorContext, "activas" | "cierresExtra">,
): { d: number; t: number } {
  let d = hav(a, b) * 1.35;
  const dif = ((a.dif || 1.1) + (b.dif || 1.1)) / 2;
  let t = (d / (46 / dif)) * 60;
  const toca = (m: string) => a.mun === m || b.mun === m;
  if (
    ctx.activas.has("cierreSimijaca") &&
    toca("Simijaca") &&
    !(a.mun === "Simijaca" && b.mun === "Simijaca")
  ) {
    d += 14;
    t += 25;
  }
  for (const m of ctx.cierresExtra) {
    if (toca(m) && !(a.mun === m && b.mun === m)) {
      d += 9;
      t += 18;
    }
  }
  return { d, t };
}

export function listoDesde(p: Parada, activas: Set<string>): [number, number] {
  let ini = p.win ? p.win[0] : 0;
  const fin = p.win ? p.win[1] : 24 * 60;
  if (p.fusaCentro && activas.has("camionesFusa")) ini = Math.max(ini, 9 * 60);
  if (p.reintento) ini = Math.max(ini, p.reintento);
  return [ini, fin];
}

export function simular(
  ids: number[],
  ctx: MotorContext,
  inicio?: { lat: number; lon: number; dif?: number; mun?: string } | null,
  horaIni?: number,
): SimResult {
  const base = { ...fixtures.base, dif: 1.0, mun: "Funza" };
  let pos: { lat: number; lon: number; dif?: number; mun?: string } = inicio || base;
  let t = horaIni ?? INICIO;
  let dist = 0;
  let tarde = 0;
  let espera = 0;
  let fueraVentana = 0;
  const llegadas: Llegada[] = [];

  for (const id of ids) {
    const p = ctx.paradaPorId(id);
    if (!p) continue;
    const tr = tramo(pos, p, ctx);
    dist += tr.d;
    t += tr.t;
    const [ini, fin] = listoDesde(p, ctx.activas);
    if (p.zonaAzul && ctx.activas.has("zonaAzul") && t >= 11 * 60 && t < 14 * 60) {
      espera += 14 * 60 - t;
      t = 14 * 60;
    }
    if (t < ini) {
      espera += ini - t;
      t = ini;
    }
    const atraso = Math.max(0, t - fin);
    if (atraso > 0) {
      tarde += atraso;
      fueraVentana++;
    }
    llegadas.push({ id, eta: t, atraso });
    t += SERVICIO;
    pos = p;
  }

  const vuelta = tramo(pos, base, ctx);
  dist += vuelta.d;
  t += vuelta.t;
  return { llegadas, km: dist, fin: t, min: t - (horaIni ?? INICIO), tarde, espera, fueraVentana };
}

const costo = (r: SimResult) => r.min + r.tarde * 12 + r.km * 0.15;

export function optimizarOrden(
  ids: number[],
  ctx: MotorContext,
  inicio?: { lat: number; lon: number; dif?: number; mun?: string } | null,
  horaIni?: number,
): number[] {
  if (ids.length < 2) return ids.slice();
  let pos: { lat: number; lon: number } = inicio || fixtures.base;
  const rest = ids.slice();
  let orden: number[] = [];

  while (rest.length) {
    let mejor = 0;
    let mc = Infinity;
    rest.forEach((id, i) => {
      const p = ctx.paradaPorId(id);
      if (!p) return;
      const [ini] = listoDesde(p, ctx.activas);
      const c = hav(pos, p) + (ini > INICIO ? (ini - INICIO) / 30 : 0);
      if (c < mc) {
        mc = c;
        mejor = i;
      }
    });
    const [id] = rest.splice(mejor, 1);
    orden.push(id);
    const nextPos = ctx.paradaPorId(id);
    if (nextPos) pos = nextPos;
  }

  let mejorC = costo(simular(orden, ctx, inicio, horaIni));
  let mejoro = true;
  let vueltas = 0;
  while (mejoro && vueltas++ < 60) {
    mejoro = false;
    for (let i = 0; i < orden.length - 1; i++) {
      for (let j = i + 1; j < orden.length; j++) {
        const prueba = orden
          .slice(0, i)
          .concat(orden.slice(i, j + 1).reverse(), orden.slice(j + 1));
        const c = costo(simular(prueba, ctx, inicio, horaIni));
        if (c < mejorC - 0.01) {
          orden = prueba;
          mejorC = c;
          mejoro = true;
        }
      }
    }
    for (let i = 0; i < orden.length; i++) {
      for (let j = 0; j < orden.length; j++) {
        if (i === j) continue;
        const prueba = orden.slice();
        const [x] = prueba.splice(i, 1);
        prueba.splice(j, 0, x);
        const c = costo(simular(prueba, ctx, inicio, horaIni));
        if (c < mejorC - 0.01) {
          orden = prueba;
          mejorC = c;
          mejoro = true;
        }
      }
    }
  }

  return orden;
}

export function asignar(paradas: Parada[]): MapaRutas {
  const carga = Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, 0]));
  const grupos: MapaRutas = Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, []]));
  const orden = paradas.slice().sort((a, b) => b.guias - a.guias);

  for (const p of orden) {
    const cands = fixtures.vehiculos
      .filter((v) => (SEMANAL.has(p.mun) ? v.semanal : !v.semanal))
      .map((v) => ({ v, d: hav({ lat: v.hub[0], lon: v.hub[1] }, p) }))
      .sort((a, b) => a.d - b.d);
    const elegido = cands.find((c) => carga[c.v.id] + p.guias <= CAPACIDAD) || cands[0];
    grupos[elegido.v.id].push(p.id);
    carga[elegido.v.id] += p.guias;
  }

  return grupos;
}

export function rutasPlanilla(paradas: Parada[]): MapaRutas {
  const mapIds = new Set(paradas.map((p) => p.id));
  const g: MapaRutas = Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, []]));
  const enPlan = new Set<number>();

  for (const v of fixtures.vehiculos) {
    for (const id of fixtures.ordenPlanilla[v.id] || []) {
      if (mapIds.has(id)) {
        g[v.id].push(id);
        enPlan.add(id);
      }
    }
  }
  for (const p of paradas) {
    if (!enPlan.has(p.id)) {
      g[p.planVeh || "V3"].push(p.id);
    }
  }
  return g;
}

export function totales(
  rutas: MapaRutas | null,
  ctx: MotorContext,
): { km: number; min: number; fuera: number; n: number } {
  let kmT = 0;
  let minT = 0;
  let fuera = 0;
  let n = 0;
  for (const v of fixtures.vehiculos) {
    const ids = rutas?.[v.id] || [];
    if (!ids.length) continue;
    const r = simular(ids, ctx);
    kmT += r.km;
    minT += r.min;
    fuera += r.fueraVentana;
    n += ids.length;
  }
  return { km: kmT, min: minT, fuera, n };
}
