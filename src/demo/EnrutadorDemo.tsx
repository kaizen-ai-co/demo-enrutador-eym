import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import type { EnrutadorContent } from "@/content/schemas";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/utils";
import MapaEnrutador from "./MapaEnrutador";
import {
  asignar,
  CAPACIDAD,
  crearParada,
  crearParadasEjemplo,
  dur,
  fixtures,
  hora,
  INICIO,
  interpretarLineas,
  jitter,
  km,
  optimizarOrden,
  rutasPlanilla,
  SERVICIO,
  simular,
  totales,
  tramo,
  type EstadoParada,
  type MapaRutas,
  type MotorContext,
  type Parada,
  type Vehiculo,
} from "./enrutador";

type VistaId = "despacho" | "mapa" | "conductor" | "resumen";

const STORAGE_KEY = "kaizen_enrutador_eym_v1";

const DEFAULT_PASTE = [
  "Ferretería Nueva | Cra 3 #4-15, Sopó | 3",
  "Repuestos El Puente | Cl 5 #2-20, La Vega | 2",
  "Cliente con GPS | 4.9612, -74.0115 | 1",
  "Tienda Ejemplo | Cl 1 #1-01, Medellín | 1",
].join("\n");

const routeBgClass: Record<Vehiculo["token"], string> = {
  "route-1": "bg-route-1",
  "route-2": "bg-route-2",
  "route-3": "bg-route-3",
  "route-4": "bg-route-4",
  "route-5": "bg-route-5",
};

export default function EnrutadorDemo({ content }: { content: EnrutadorContent }) {
  const c = content;
  const [vista, setVista] = useState<VistaId>("despacho");
  const [paradas, setParadas] = useState<Parada[]>(() => crearParadasEjemplo());
  const [rutas, setRutas] = useState<MapaRutas | null>(null);
  const [optimizado, setOptimizado] = useState(false);
  const [filtro, setFiltro] = useState<string>("todas");
  const [modoMapa, setModoMapa] = useState<"plan" | "opt">("opt");
  const [restricciones, setRestricciones] = useState(() =>
    fixtures.restricciones.map((r) => ({ ...r })),
  );
  const [cierresExtra, setCierresExtra] = useState<Set<string>>(() => new Set());

  // Estado del conductor y modo sin señal
  const [condVeh, setCondVeh] = useState("V3");
  const [online, setOnline] = useState(true);
  const [cola, setCola] = useState<string[]>([]);
  const [condIdx, setCondIdx] = useState<Record<string, number>>(() =>
    Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, 0])),
  );
  const [condReloj, setCondReloj] = useState<Record<string, number>>(() =>
    Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, INICIO])),
  );
  const [condPos, setCondPos] = useState<Record<string, Parada | null>>(() =>
    Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, null])),
  );
  const [syncSnapshot, setSyncSnapshot] = useState<{
    rutas: MapaRutas | null;
    estados: Record<number, EstadoParada>;
    horaStr: string;
  } | null>(null);

  // Avisos oficiales de movilidad
  const [avisosRecibidos, setAvisosRecibidos] = useState<string[]>([]);
  const [avisosAplicados, setAvisosAplicados] = useState<Set<string>>(() => new Set());
  const [avisosLeidos, setAvisosLeidos] = useState(0);

  // Guía interactiva y modo escritorio (Split-View estilo enrutador vs Celular + Guía)
  const [desktopMode, setDesktopMode] = useState<"split" | "phone">("split");
  const [pasosHechos, setPasosHechos] = useState<Set<number>>(() => new Set([0]));
  const [cargando, setCargando] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | null>(null);

  // Modales nativos <dialog>
  const dlgPegarRef = useRef<HTMLDialogElement | null>(null);
  const dlgAddRef = useRef<HTMLDialogElement | null>(null);
  const dlgRestrRef = useRef<HTMLDialogElement | null>(null);
  const dlgAvisosRef = useRef<HTMLDialogElement | null>(null);
  const dlgDirRef = useRef<HTMLDialogElement | null>(null);
  const dlgGuideRef = useRef<HTMLDialogElement | null>(null);

  const [txtPegar, setTxtPegar] = useState(DEFAULT_PASTE);
  const [errPegar, setErrPegar] = useState<string[]>([]);
  const [addClient, setAddClient] = useState("");
  const [addAddress, setAddAddress] = useState("");
  const [addMun, setAddMun] = useState("Mosquera");
  const [addGuides, setAddGuides] = useState(3);
  const [addError, setAddError] = useState(false);
  const [nuevaDir, setNuevaDir] = useState("Cra 10 #5-30");
  const [nuevoMun, setNuevoMun] = useState("Sopó");

  // Cargar cola offline persistida si existe
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const data = JSON.parse(saved) as { cola?: string[] };
      if (Array.isArray(data.cola) && data.cola.length > 0) {
        setCola(data.cola);
      }
    } catch {
      /* almacenamiento no disponible */
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ cola }));
    } catch {
      /* almacenamiento no disponible */
    }
  }, [cola]);

  const avisar = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4200);
  };

  const marcarPaso = (idx: number) => {
    setPasosHechos((prev) => {
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  };

  const activasSet = useMemo(
    () => new Set(restricciones.filter((r) => r.activa).map((r) => r.id)),
    [restricciones],
  );

  const paradaPorId = (id: number) => paradas.find((p) => p.id === id);

  const ctx: MotorContext = useMemo(
    () => ({
      paradaPorId: (id: number) => paradas.find((p) => p.id === id),
      activas: activasSet,
      cierresExtra,
    }),
    [paradas, activasSet, cierresExtra],
  );

  const planRutas = useMemo(() => rutasPlanilla(paradas), [paradas]);

  const cargarEjemplo = () => {
    setParadas(crearParadasEjemplo());
    setOptimizado(false);
    setRutas(null);
    setCierresExtra(new Set());
    avisar("Planilla de ejemplo cargada: 32 paradas en 22 municipios.");
  };

  const optimizar = (despues?: () => void) => {
    if (!paradas.length) {
      avisar("Primero cargue la planilla o pegue direcciones.");
      return;
    }
    setCargando(true);
    window.setTimeout(() => {
      const t0 = performance.now();
      const g = asignar(paradas);
      const nextRutas: MapaRutas = {};
      for (const v of fixtures.vehiculos) {
        nextRutas[v.id] = optimizarOrden(g[v.id], ctx);
      }
      const elapsed = (performance.now() - t0) / 1000;
      const resetParadas = paradas.map((p) => ({
        ...p,
        estado: "pendiente" as EstadoParada,
        reintento: null,
      }));
      const nextCtx: MotorContext = {
        paradaPorId: (id) => resetParadas.find((p) => p.id === id),
        activas: activasSet,
        cierresExtra,
      };

      setParadas(resetParadas);
      setRutas(nextRutas);
      setOptimizado(true);
      setModoMapa("opt");
      setFiltro("todas");
      setCondIdx(Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, 0])));
      setCondReloj(Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, INICIO])));
      setCondPos(Object.fromEntries(fixtures.vehiculos.map((v) => [v.id, null])));
      setSyncSnapshot({
        rutas: nextRutas,
        estados: Object.fromEntries(resetParadas.map((p) => [p.id, "pendiente"])),
        horaStr: new Date().toLocaleTimeString("es-CO", {
          hour: "numeric",
          minute: "2-digit",
        }),
      });
      setCargando(false);

      const a = totales(planRutas, nextCtx);
      const b = totales(nextRutas, nextCtx);
      avisar(
        `Rutas optimizadas en ${elapsed.toFixed(2).replace(".", ",")} s · ${Math.round(
          a.km - b.km,
        )} km y ${dur(a.min - b.min)} menos que la planilla.`,
      );
      marcarPaso(1);
      if (despues) despues();
      else setVista("mapa");
    }, 550);
  };

  const reoptimizarCon = (
    nextActivas: Set<string>,
    nextCierres: Set<string>,
    nextParadas = paradas,
  ) => {
    if (!optimizado || !rutas) return null;
    const localCtx: MotorContext = {
      paradaPorId: (id) => nextParadas.find((p) => p.id === id),
      activas: nextActivas,
      cierresExtra: nextCierres,
    };
    const nextRutas: MapaRutas = {};
    for (const v of fixtures.vehiculos) {
      const i = condIdx[v.id] || 0;
      const hechas = (rutas[v.id] || []).slice(0, i);
      const resto = (rutas[v.id] || []).slice(i);
      const desde = i ? condPos[v.id] : null;
      nextRutas[v.id] = hechas.concat(
        optimizarOrden(resto, localCtx, desde, i ? condReloj[v.id] : undefined),
      );
    }
    setRutas(nextRutas);
    if (online) {
      setSyncSnapshot({
        rutas: nextRutas,
        estados: Object.fromEntries(nextParadas.map((p) => [p.id, p.estado])),
        horaStr: new Date().toLocaleTimeString("es-CO", {
          hour: "numeric",
          minute: "2-digit",
        }),
      });
    }
    return { nextRutas, localCtx };
  };

  const registrarCambio = (txt: string, nextParadas: Parada[], nextRutas: MapaRutas | null) => {
    if (online) {
      setSyncSnapshot({
        rutas: nextRutas,
        estados: Object.fromEntries(nextParadas.map((p) => [p.id, p.estado])),
        horaStr: new Date().toLocaleTimeString("es-CO", {
          hour: "numeric",
          minute: "2-digit",
        }),
      });
    } else {
      setCola((prev) => [...prev, txt]);
    }
  };

  const cambiarConexion = () => {
    if (online) {
      setOnline(false);
      avisar("Sin señal: la ruta sigue funcionando en el celular y los cambios quedan guardados.");
    } else {
      setOnline(true);
      const n = cola.length;
      setCola([]);
      setSyncSnapshot({
        rutas,
        estados: Object.fromEntries(paradas.map((p) => [p.id, p.estado])),
        horaStr: new Date().toLocaleTimeString("es-CO", {
          hour: "numeric",
          minute: "2-digit",
        }),
      });
      if (n > 0) {
        marcarPaso(5);
        avisar(
          `Señal recuperada: ${n} cambio${n > 1 ? "s" : ""} sincronizado${
            n > 1 ? "s" : ""
          } con el despacho.`,
        );
      } else {
        avisar("En línea.");
      }
    }
  };

  // ---- Acciones del conductor ----
  const rutaCondActual = rutas?.[condVeh] || [];
  const idxCondActual = condIdx[condVeh] || 0;
  const sigParada =
    idxCondActual < rutaCondActual.length ? paradaPorId(rutaCondActual[idxCondActual]) : undefined;

  const etasConductor = useMemo(() => {
    if (!optimizado || !rutas) return null;
    const i = condIdx[condVeh] || 0;
    const r = rutas[condVeh] || [];
    return simular(r.slice(i), ctx, i ? condPos[condVeh] : null, condReloj[condVeh]);
  }, [optimizado, rutas, condVeh, condIdx, condPos, condReloj, ctx]);

  const handleEntregar = () => {
    if (!sigParada || !etasConductor) return;
    const eta = etasConductor.llegadas[0]?.eta ?? condReloj[condVeh];
    const nextParadas = paradas.map((item) =>
      item.id === sigParada.id ? { ...item, estado: "entregada" as EstadoParada } : item,
    );
    setParadas(nextParadas);
    setCondReloj((prev) => ({ ...prev, [condVeh]: eta + SERVICIO }));
    setCondPos((prev) => ({ ...prev, [condVeh]: sigParada }));
    setCondIdx((prev) => ({ ...prev, [condVeh]: (prev[condVeh] || 0) + 1 }));
    registrarCambio(`Entregada: ${sigParada.cliente}`, nextParadas, rutas);
    avisar(`✓ Entregado en ${sigParada.cliente} · ${hora(eta)}`);
  };

  const handleNoEsta = () => {
    if (!sigParada || !etasConductor || !rutas) return;
    const eta = etasConductor.llegadas[0]?.eta ?? condReloj[condVeh];
    const nextClock = eta + 4;
    const reintento = eta + 60;
    const nextParadas = paradas.map((item) =>
      item.id === sigParada.id ? { ...item, estado: "reintento" as EstadoParada, reintento } : item,
    );
    const localCtx: MotorContext = {
      paradaPorId: (id) => nextParadas.find((p) => p.id === id),
      activas: activasSet,
      cierresExtra,
    };
    const r = rutas[condVeh] || [];
    const reorden = r
      .slice(0, idxCondActual)
      .concat(optimizarOrden(r.slice(idxCondActual), localCtx, sigParada, nextClock));
    const nextRutas = { ...rutas, [condVeh]: reorden };
    const nuevaSim = simular(reorden.slice(idxCondActual), localCtx, sigParada, nextClock);
    const pos = reorden.indexOf(sigParada.id) - idxCondActual + 1;

    setParadas(nextParadas);
    setRutas(nextRutas);
    setCondReloj((prev) => ({ ...prev, [condVeh]: nextClock }));
    setCondPos((prev) => ({ ...prev, [condVeh]: sigParada }));
    registrarCambio(`Cliente no estaba: ${sigParada.cliente}`, nextParadas, nextRutas);
    avisar(
      `Ruta recalculada: ${sigParada.cliente} pasa a la parada ${pos} (vuelve después de ${hora(
        reintento,
      )}). Fin estimado: ${hora(nuevaSim.fin)}`,
    );
    marcarPaso(4);
  };

  const handleAplicarCambioDir = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!sigParada || !rutas) {
      dlgDirRef.current?.close();
      return;
    }
    const m = fixtures.municipios[nuevoMun];
    const dir = nuevaDir.trim() || "Dirección nueva";
    const [lat, lon] = jitter(m[0], m[1], dir + nuevoMun);
    const nextParadas = paradas.map((item) =>
      item.id === sigParada.id
        ? {
            ...item,
            mun: nuevoMun,
            dir,
            lat,
            lon,
            dif: m[2],
            zonaAzul: false,
            fusaCentro: false,
          }
        : item,
    );
    const localCtx: MotorContext = {
      paradaPorId: (id) => nextParadas.find((p) => p.id === id),
      activas: activasSet,
      cierresExtra,
    };
    const i = condIdx[condVeh] || 0;
    const r = rutas[condVeh] || [];
    const reorden = r
      .slice(0, i)
      .concat(
        optimizarOrden(r.slice(i), localCtx, i ? condPos[condVeh] : null, condReloj[condVeh]),
      );
    const nextRutas = { ...rutas, [condVeh]: reorden };
    const nuevaSim = simular(
      reorden.slice(i),
      localCtx,
      i ? condPos[condVeh] : null,
      condReloj[condVeh],
    );

    setParadas(nextParadas);
    setRutas(nextRutas);
    registrarCambio(
      `Dirección corregida: ${sigParada.cliente} → ${nuevoMun}`,
      nextParadas,
      nextRutas,
    );
    avisar(
      `Dirección actualizada a ${dir}, ${nuevoMun}. Ruta recalculada · fin estimado: ${hora(
        nuevaSim.fin,
      )}`,
    );
    marcarPaso(4);
    dlgDirRef.current?.close();
  };

  const handleNovedadVia = () => {
    if (!sigParada) return;
    const nextCierres = new Set(cierresExtra);
    nextCierres.add(sigParada.mun);
    setCierresExtra(nextCierres);
    const res = reoptimizarCon(activasSet, nextCierres);
    registrarCambio(`Vía con novedad hacia ${sigParada.mun}`, paradas, res?.nextRutas ?? rutas);
    avisar(
      `Novedad registrada: vía hacia ${sigParada.mun} con desvío. El despacho la ve y todas las rutas se recalculan.`,
    );
    marcarPaso(2);
  };

  // ---- Pegar / Importar CSV ----
  const handlePegarSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { nuevas, errores } = interpretarLineas(txtPegar.split("\n"), paradas.length);
    if (errores.length > 0) {
      setErrPegar(
        nuevas.length > 0
          ? [
              ...errores,
              `Quite o corrija esas líneas para agregar las ${nuevas.length} que sí están bien.`,
            ]
          : errores,
      );
      return;
    }
    const base = paradas.length ? paradas : crearParadasEjemplo();
    const next = [...base, ...nuevas];
    setParadas(next);
    setErrPegar([]);
    dlgPegarRef.current?.close();
    avisar(
      `${nuevas.length} dirección${nuevas.length > 1 ? "es" : ""} agregada${
        nuevas.length > 1 ? "s" : ""
      }. ${
        nuevas.some((p) => p.homonimo)
          ? "Hay municipios con el mismo nombre: se ubicaron en Cundinamarca."
          : ""
      }`,
    );
    marcarPaso(0);
    if (optimizado) {
      optimizar();
    }
  };

  const handleCsvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const txt = await file.text();
    const lineas = txt
      .split(/\r?\n/)
      .slice(1)
      .map((l) => {
        const cols = l.split(/[;,\t]/);
        return cols.length >= 3 ? `${cols[0]} | ${cols[1]}, ${cols[2]} | ${cols[3] || 2}` : l;
      });
    const { nuevas, errores } = interpretarLineas(lineas, paradas.length);
    if (nuevas.length > 0) {
      setParadas(nuevas);
      setOptimizado(false);
      setRutas(null);
    }
    avisar(
      `${nuevas.length} paradas importadas${
        errores.length ? ` · ${errores.length} líneas sin municipio de Cundinamarca` : ""
      }.`,
    );
    e.target.value = "";
  };

  const handleAddStopSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!addClient.trim() || !addAddress.trim()) {
      setAddError(true);
      return;
    }
    const nueva = crearParada({
      cliente: addClient.trim(),
      dir: addAddress.trim(),
      mun: addMun,
      guias: addGuides,
    });
    const base = paradas.length ? paradas : crearParadasEjemplo();
    const next = [...base, nueva];
    setParadas(next);
    setAddClient("");
    setAddAddress("");
    setAddGuides(3);
    setAddError(false);
    dlgAddRef.current?.close();
    avisar(
      `${nueva.cliente} agregada en ${nueva.mun}, Cundinamarca.${
        nueva.homonimo ? " Municipio con homónimo resuelto en Cundinamarca." : ""
      }`,
    );
    marcarPaso(0);
    if (optimizado) optimizar();
  };

  // ---- Avisos de movilidad ----
  const getAfectados = (mun: string | null) => {
    if (!mun) return [];
    const r = rutas || planRutas;
    return fixtures.vehiculos
      .map((v) => ({
        v,
        n: (r[v.id] || []).filter((id) => paradaPorId(id)?.mun === mun).length,
      }))
      .filter((x) => x.n > 0);
  };

  const llegaAviso = (id?: string) => {
    const sig = id
      ? fixtures.alertas.find((a) => a.id === id)
      : fixtures.alertas.find((a) => !avisosRecibidos.includes(a.id));
    if (!sig) {
      avisar("No hay más avisos de ejemplo.");
      return;
    }
    setAvisosRecibidos((prev) => (prev.includes(sig.id) ? prev : [sig.id, ...prev]));
    const af = getAfectados(sig.mun);
    avisar(
      `🔔 Aviso de movilidad: ${sig.titulo}.${
        af.length ? ` Afecta a ${af.map((x) => x.v.id).join(", ")}.` : ""
      }`,
    );
  };

  const aplicarAviso = (id: string) => {
    const a = fixtures.alertas.find((item) => item.id === id);
    if (!a || avisosAplicados.has(id)) return;
    const antes = optimizado && rutas ? totales(rutas, ctx) : null;
    const nextRestr = restricciones.map((r) => (r.id === a.restrId ? { ...r, activa: true } : r));
    const nextCierres = new Set(cierresExtra);
    if (a.cierreMun) nextCierres.add(a.cierreMun);
    const nextActivas = new Set(nextRestr.filter((r) => r.activa).map((r) => r.id));

    setRestricciones(nextRestr);
    setCierresExtra(nextCierres);
    setAvisosAplicados((prev) => {
      const n = new Set(prev);
      n.add(id);
      return n;
    });

    const res = reoptimizarCon(nextActivas, nextCierres);
    if (antes && res) {
      const d = totales(res.nextRutas, res.localCtx);
      const dk = Math.round(d.km - antes.km);
      const dm = Math.round(d.min - antes.min);
      const cambio =
        [dk > 0 ? `+${dk} km de desvío` : "", dm > 0 ? `+${dur(dm)}` : ""]
          .filter(Boolean)
          .join(", ") || "sin costo extra";
      avisar(
        `Aviso aplicado: rutas recalculadas (${cambio}). Los conductores afectados ya lo ven.`,
      );
    } else {
      avisar("Aviso aplicado. Se tendrá en cuenta al optimizar.");
    }
    marcarPaso(7);
  };

  // ---- Guía de 8 pasos (escritorio) ----
  const conRutas = (fn: () => void) => {
    if (optimizado) fn();
    else optimizar(fn);
  };

  const ejecutarPasoGuia = (idx: number) => {
    switch (idx) {
      case 0:
        if (!paradas.length) cargarEjemplo();
        setVista("despacho");
        marcarPaso(0);
        break;
      case 1:
        optimizar();
        break;
      case 2:
        conRutas(() => {
          setFiltro("V4");
          setVista("mapa");
          dlgRestrRef.current?.showModal();
        });
        break;
      case 3:
        setVista("despacho");
        marcarPaso(3);
        break;
      case 4:
        conRutas(() => {
          setCondVeh("V3");
          setVista("conductor");
        });
        break;
      case 5:
        conRutas(() => {
          setVista("conductor");
          if (online) cambiarConexion();
        });
        break;
      case 6:
        conRutas(() => {
          setVista("resumen");
          marcarPaso(6);
        });
        break;
      case 7:
        conRutas(() => {
          setFiltro("V2");
          setVista("mapa");
          llegaAviso("a2");
          setAvisosLeidos(avisosRecibidos.length + 1);
          dlgAvisosRef.current?.showModal();
        });
        break;
      default:
        break;
    }
  };

  const renderChips = (p: Parada) => (
    <div className="mt-1 flex flex-wrap gap-1">
      {p.win && (
        <span className="inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-secondary-fg">
          🕑 {hora(p.win[0])}–{hora(p.win[1])}
        </span>
      )}
      {p.zonaAzul && activasSet.has("zonaAzul") && (
        <span className="inline-flex items-center rounded-full border border-alert-warn-border bg-alert-warn-bg px-2 py-0.5 text-[11px] font-semibold text-warning">
          {c.mapa.legendBlueZone.replace("◌ ", "")} 11–2
        </span>
      )}
      {p.fusaCentro && activasSet.has("camionesFusa") && (
        <span className="inline-flex items-center rounded-full border border-alert-warn-border bg-alert-warn-bg px-2 py-0.5 text-[11px] font-semibold text-warning">
          {c.mapa.legendTrucks.replace("◌ ", "")} ≥ 9:00
        </span>
      )}
      {((p.mun === "Simijaca" && activasSet.has("cierreSimijaca")) || cierresExtra.has(p.mun)) && (
        <span className="inline-flex items-center rounded-full border border-alert-danger-border bg-alert-danger-bg px-2 py-0.5 text-[11px] font-semibold text-danger">
          {c.mapa.closureLabel}
        </span>
      )}
      {p.homonimo && (
        <span
          title={p.homonimo.join(", ")}
          className="inline-flex items-center rounded-full border border-alert-ok-border bg-alert-ok-bg px-2 py-0.5 text-[11px] font-semibold text-success"
        >
          ✓ {p.mun}, Cundinamarca
        </span>
      )}
      {p.estado === "entregada" && (
        <span className="inline-flex items-center rounded-full border border-alert-ok-border bg-alert-ok-bg px-2 py-0.5 text-[11px] font-semibold text-success">
          ✓
        </span>
      )}
      {p.estado === "reintento" && (
        <span className="inline-flex items-center rounded-full border border-alert-warn-border bg-alert-warn-bg px-2 py-0.5 text-[11px] font-semibold text-warning">
          {c.conductor.retryChip}
        </span>
      )}
    </div>
  );

  const homonimosActivos = paradas.filter((p) => Boolean(p.homonimo));
  const rutasActivasMapa =
    modoMapa === "opt" && optimizado ? syncSnapshot?.rutas || rutas || planRutas : planRutas;
  const sinLeer = Math.max(0, avisosRecibidos.length - avisosLeidos);
  const totalRestrActivas = restricciones.filter((r) => r.activa).length + cierresExtra.size;
  const totalGuias = paradas.reduce((acc, p) => acc + p.guias, 0);

  const despachoList = useMemo(() => {
    const src = optimizado && rutas ? rutas : planRutas;
    return fixtures.vehiculos.flatMap((v) =>
      (src[v.id] || [])
        .map((id, i) => ({ p: paradas.find((x) => x.id === id), n: i + 1, v }))
        .filter((item): item is { p: Parada; n: number; v: Vehiculo } => Boolean(item.p)),
    );
  }, [optimizado, rutas, planRutas, paradas]);

  const resumenTotales = useMemo(() => {
    if (!optimizado || !rutas) return null;
    const a = totales(planRutas, ctx);
    const b = totales(syncSnapshot?.rutas || rutas, ctx);
    const pk = Math.round((1 - b.km / a.km) * 100);
    const pm = Math.round((1 - b.min / a.min) * 100);
    const maxKm = Math.max(
      ...fixtures.vehiculos.map((v) => simular(planRutas[v.id] || [], ctx).km),
      1,
    );
    const entregadas = paradas.filter((p) => p.estado === "entregada").length;
    return { a, b, pk, pm, maxKm, entregadas };
  }, [optimizado, rutas, planRutas, syncSnapshot, ctx, paradas]);

  const renderGuideSteps = () => (
    <ol className="grid gap-2">
      {c.guia.steps.map((step, i) => {
        const done = pasosHechos.has(i);
        return (
          <li
            key={step.id}
            className="grid grid-cols-[28px_1fr] gap-x-2.5 gap-y-1 rounded-lg border border-border bg-bg p-3 shadow-xs"
          >
            <span
              className={cn(
                "row-span-2 grid h-7 w-7 place-items-center rounded-full text-xs font-extrabold",
                done ? "bg-success text-bg" : "bg-secondary text-primary",
              )}
            >
              {done ? "✓" : i + 1}
            </span>
            <strong className="text-sm font-bold text-fg">{step.title}</strong>
            <span className="text-xs text-muted">{step.detail}</span>
            <button
              type="button"
              onClick={() => {
                ejecutarPasoGuia(i);
                dlgGuideRef.current?.close();
              }}
              className="col-start-2 mt-1 min-h-9 justify-self-start rounded-md border border-border bg-bg px-2.5 text-xs font-bold text-fg hover:bg-surface"
            >
              {c.guia.showButton}
            </button>
          </li>
        );
      })}
    </ol>
  );

  const renderMapBox = () => (
    <div className="relative h-full w-full flex-1">
      {/* Filtros superiores por vehículo */}
      <div
        role="group"
        aria-label={c.mapa.heading}
        className="absolute top-2.5 right-2.5 left-2.5 z-10 flex gap-1.5 overflow-x-auto pb-1"
      >
        <button
          type="button"
          aria-pressed={filtro === "todas"}
          onClick={() => setFiltro("todas")}
          className={cn(
            "min-h-8 shrink-0 rounded-full border px-2.5 text-xs font-bold shadow-xs",
            filtro === "todas" ? "border-fg bg-fg text-bg" : "border-border bg-bg text-fg",
          )}
        >
          {c.mapa.filterAll}
        </button>
        {fixtures.vehiculos.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={filtro === v.id}
            onClick={() => setFiltro(v.id)}
            className={cn(
              "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold shadow-xs",
              filtro === v.id ? "border-fg bg-fg text-bg" : "border-border bg-bg text-fg",
            )}
          >
            <span
              aria-hidden="true"
              className={cn("h-2.5 w-2.5 rounded-full", routeBgClass[v.token])}
            />
            {v.id} · {v.zona}
          </button>
        ))}
      </div>

      <MapaEnrutador
        content={c}
        paradas={paradas}
        rutas={rutasActivasMapa}
        filtro={filtro}
        modo={modoMapa}
        optimizado={optimizado}
        activas={activasSet}
        cierresExtra={cierresExtra}
        online={online}
        onSelectStop={(id, vehId) => {
          const p = paradaPorId(id);
          setFiltro(vehId);
          if (p)
            avisar(`${p.cliente} · ${p.dir}, ${p.mun} · ${p.guias} ${c.despacho.guidesSuffix}`);
        }}
      />

      {/* Switch Planilla | Optimizada */}
      <div
        role="group"
        aria-label={c.mapa.sheetOptTitle}
        className="absolute right-2.5 bottom-5 z-10 flex rounded-full border border-border bg-bg p-0.5 shadow-sm"
      >
        <button
          type="button"
          aria-pressed={modoMapa === "plan" || !optimizado}
          onClick={() => setModoMapa("plan")}
          className={cn(
            "min-h-7 rounded-full px-2.5 text-[11px] font-bold",
            modoMapa === "plan" || !optimizado ? "bg-primary text-primary-fg" : "text-fg",
          )}
        >
          {c.mapa.modePlan}
        </button>
        <button
          type="button"
          aria-pressed={modoMapa === "opt" && optimizado}
          onClick={() => {
            if (!optimizado) optimizar();
            else setModoMapa("opt");
          }}
          className={cn(
            "min-h-7 rounded-full px-2.5 text-[11px] font-bold",
            modoMapa === "opt" && optimizado ? "bg-primary text-primary-fg" : "text-fg",
          )}
        >
          {c.mapa.modeOpt}
        </button>
      </div>
    </div>
  );

  const renderRoutesSheet = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <strong className="text-sm font-extrabold text-fg">
          {modoMapa === "plan" || !optimizado ? c.mapa.sheetPlanTitle : c.mapa.sheetOptTitle}
        </strong>
        {syncSnapshot && optimizado && (
          <span className="text-[11px] text-muted">{syncSnapshot.horaStr}</span>
        )}
      </div>

      {!optimizado && (
        <div className="rounded-md border border-alert-warn-border bg-alert-warn-bg p-2.5 text-xs">
          <strong className="block font-bold text-fg">{c.mapa.notOptimizedTitle}</strong>
          <p className="mt-0.5 text-muted">{c.mapa.notOptimizedBody}</p>
          <button
            type="button"
            onClick={() => optimizar()}
            className="mt-2 min-h-8 rounded-md bg-primary px-3 text-xs font-bold text-primary-fg"
          >
            {c.mapa.optimizeNowBtn}
          </button>
        </div>
      )}

      <div className="space-y-2">
        {fixtures.vehiculos
          .filter((v) => filtro === "todas" || v.id === filtro)
          .map((v) => {
            const ids = rutasActivasMapa[v.id] || [];
            if (!ids.length) return null;
            const sim = simular(ids, ctx);
            const guias = ids.reduce((acc, id) => acc + (paradaPorId(id)?.guias ?? 0), 0);
            return (
              <div key={v.id} className="rounded-md border border-border bg-bg p-2.5">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn("h-3 w-3 rounded-full", routeBgClass[v.token])}
                  />
                  <b className="flex-1 text-xs font-extrabold text-fg">
                    {v.id} · {v.nombre}
                  </b>
                  <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-bold text-fg">
                    {v.placa}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-2.5 text-[11px] text-muted">
                  <span>
                    <strong className="text-fg">{ids.length}</strong> {c.mapa.stopsUnit}
                  </span>
                  <span>
                    <strong className="text-fg">{km(sim.km)}</strong>
                  </span>
                  <span>
                    <strong className="text-fg">{dur(sim.min)}</strong>
                  </span>
                  <span>
                    <strong className="text-fg">
                      {guias}/{CAPACIDAD}
                    </strong>{" "}
                    {c.mapa.guidesUnit}
                  </span>
                  {sim.fueraVentana > 0 && (
                    <span className="font-bold text-danger">
                      {sim.fueraVentana} {c.mapa.outOfWindowSuffix}
                    </span>
                  )}
                </div>

                {(filtro !== "todas" || desktopMode === "split") && (
                  <ol className="mt-2 grid gap-1 border-t border-border pt-2">
                    {sim.llegadas.map((l, i) => {
                      const p = paradaPorId(l.id);
                      if (!p) return null;
                      return (
                        <li
                          key={l.id}
                          className="grid grid-cols-[22px_1fr_auto] items-center gap-2 text-xs"
                        >
                          <span
                            className={cn(
                              "grid h-5 w-5 place-items-center rounded-full text-[10px] font-extrabold text-bg",
                              routeBgClass[v.token],
                            )}
                          >
                            {i + 1}
                          </span>
                          <span className="truncate text-fg">
                            {p.cliente} <span className="text-muted">· {p.mun}</span>
                          </span>
                          <span
                            className={cn(
                              "font-bold tabular-nums",
                              l.atraso > 0 ? "text-danger" : "text-fg",
                            )}
                          >
                            {hora(l.eta)}
                          </span>
                        </li>
                      );
                    })}
                    <li className="grid grid-cols-[22px_1fr_auto] items-center gap-2 text-xs">
                      <span className="grid h-5 w-5 place-items-center rounded-full bg-fg text-[10px] font-extrabold text-bg">
                        ⌂
                      </span>
                      <span className="text-muted">{c.mapa.returnToBase}</span>
                      <span className="font-bold tabular-nums text-fg">{hora(sim.fin)}</span>
                    </li>
                  </ol>
                )}
              </div>
            );
          })}
        {filtro === "todas" && desktopMode === "phone" && (
          <p className="text-[11px] text-muted">{c.mapa.tapVehicleHint}</p>
        )}
      </div>
    </div>
  );

  const navTabs = [
    { id: "despacho", label: c.tabs.despacho },
    { id: "mapa", label: c.tabs.mapa },
    { id: "conductor", label: c.tabs.conductor },
    { id: "resumen", label: c.tabs.resumen },
  ] as const;

  return (
    <div
      className={cn(
        "min-h-full",
        desktopMode === "phone"
          ? "lg:grid lg:grid-cols-[minmax(300px,430px)_auto] lg:items-center lg:justify-center lg:gap-12 lg:p-8"
          : "lg:flex lg:items-center lg:justify-center lg:p-4",
      )}
    >
      {/* GUÍA DE ESCRITORIO (visible junto al teléfono en modo Celular + Guía) */}
      {desktopMode === "phone" && (
        <aside
          aria-label={c.guia.heading}
          className="hidden max-h-[calc(100vh-4rem)] overflow-y-auto pr-1 lg:block"
        >
          <div className="flex items-center gap-2.5 font-extrabold tracking-tight text-fg">
            <img src="/favicon.svg" alt="" width={30} height={30} className="rounded-md" />
            <span>{c.guia.brand}</span>
          </div>
          <h1 className="mt-3.5 text-3xl font-extrabold tracking-tight text-fg">
            {c.guia.heading}
          </h1>
          <p className="mt-2 text-sm text-muted">{c.guia.lead}</p>
          <span className="mt-3 inline-flex items-center rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-fg">
            {c.guia.fictionalPill}
          </span>
          <div className="mt-4">{renderGuideSteps()}</div>
          <p className="mt-4 text-xs text-muted">{c.guia.footerNote}</p>
        </aside>
      )}

      {/* CONTENEDOR APP (Split-View estilo enrutador en escritorio o Teléfono / Móvil) */}
      <div
        className={cn(
          "h-dvh w-full",
          desktopMode === "phone"
            ? "lg:h-[min(850px,calc(100vh-48px))] lg:min-h-[640px] lg:w-[400px] lg:rounded-[52px] lg:bg-fg lg:p-3 lg:shadow-2xl"
            : "lg:h-[min(860px,calc(100vh-32px))] lg:min-h-[640px] lg:max-w-[1380px] lg:rounded-2xl lg:border lg:border-border lg:bg-bg lg:shadow-xl",
        )}
      >
        <div
          className={cn(
            "relative flex h-full w-full flex-col overflow-hidden bg-surface",
            desktopMode === "phone" ? "lg:rounded-[42px]" : "lg:rounded-2xl",
          )}
        >
          {desktopMode === "phone" && (
            <div
              aria-hidden="true"
              className="hidden lg:absolute lg:top-2.5 lg:left-1/2 lg:z-30 lg:block lg:h-7 lg:w-28 lg:-translate-x-1/2 lg:rounded-full lg:bg-fg"
            />
          )}

          {/* Barra superior de la App */}
          <header
            className={cn(
              "flex flex-wrap items-center gap-2 border-b border-border bg-bg px-3.5 pt-3 pb-2.5",
              desktopMode === "phone" ? "lg:pt-11" : "lg:px-5 lg:py-3",
            )}
          >
            <img src="/favicon.svg" alt="" width={28} height={28} className="shrink-0 rounded-md" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-base font-extrabold tracking-tight text-fg">
                  {c.appHeader.title}
                </span>
                {desktopMode === "split" && (
                  <span className="hidden lg:inline-flex items-center gap-1.5">
                    <StatusBadge status="prototipo" label={c.statusLabels.prototipo} />
                  </span>
                )}
              </div>
              <div className="truncate text-[11px] font-medium text-muted">
                {c.appHeader.subtitles[vista]}
              </div>
            </div>

            {/* Controles extra solo en escritorio */}
            <div className="hidden items-center gap-1.5 lg:flex">
              {desktopMode === "split" && (
                <button
                  type="button"
                  onClick={() => dlgGuideRef.current?.showModal()}
                  className="min-h-9 rounded-full border border-border bg-surface px-3 text-xs font-bold text-fg hover:bg-secondary"
                >
                  {c.appHeader.guideToggleBtn}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDesktopMode((m) => (m === "split" ? "phone" : "split"))}
                className="min-h-9 rounded-full border border-border bg-bg px-3 text-xs font-bold text-primary hover:bg-surface"
              >
                {desktopMode === "split"
                  ? c.appHeader.layoutMobileBtn
                  : c.appHeader.layoutDesktopBtn}
              </button>
            </div>

            <button
              type="button"
              aria-label={c.appHeader.alertsAria}
              onClick={() => {
                setAvisosLeidos(avisosRecibidos.length);
                dlgAvisosRef.current?.showModal();
              }}
              className="relative inline-flex min-h-9 min-w-9 items-center justify-center rounded-full border border-border bg-bg px-2 text-xs font-bold text-fg hover:bg-surface"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              {sinLeer > 0 && (
                <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-bg">
                  {sinLeer}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-pressed={!online}
              title={c.appHeader.connectionTitle}
              onClick={cambiarConexion}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold",
                online ? "border-border bg-bg text-fg" : "border-fg bg-fg text-bg",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("h-2 w-2 rounded-full", online ? "bg-success" : "bg-warning")}
              />
              <span>{online ? c.appHeader.online : c.appHeader.offline}</span>
            </button>
          </header>

          <div className="bg-secondary px-2 py-0.5 text-center text-[11px] font-semibold text-secondary-fg">
            {c.appHeader.fictionalRibbon}
          </div>

          {/* CUERPO PRINCIPAL (Split-View en escritorio o single-column en móvil/teléfono) */}
          <div
            className={cn(
              "relative min-h-0 flex-1",
              desktopMode === "split" && "lg:grid lg:grid-cols-[440px_1fr]",
            )}
          >
            {/* Columna izquierda (en split) / contenedor único (en móvil/phone) */}
            <div
              className={cn(
                "relative flex h-full min-h-0 flex-col",
                desktopMode === "split" && "lg:border-r lg:border-border",
              )}
            >
              {/* Tabs superiores en modo escritorio Split-View */}
              {desktopMode === "split" && (
                <div
                  role="tablist"
                  aria-label={c.appHeader.title}
                  className="hidden grid-cols-4 gap-1 border-b border-border bg-bg p-1.5 lg:grid"
                >
                  {navTabs.map((t) => {
                    const selected = vista === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setVista(t.id)}
                        className={cn(
                          "relative min-h-tap rounded-md px-1.5 text-xs font-bold",
                          selected
                            ? "bg-primary text-primary-fg"
                            : "bg-surface text-fg hover:bg-secondary",
                        )}
                      >
                        {t.label}
                        {t.id === "conductor" && cola.length > 0 && (
                          <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-[10px] text-bg">
                            {cola.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* VISTAS */}
              <div className="relative min-h-0 flex-1">
                {/* 1. DESPACHO */}
                {vista === "despacho" && (
                  <section
                    aria-labelledby="t-despacho"
                    className="absolute inset-0 overflow-y-auto px-3.5 pt-3 pb-24"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 id="t-despacho" className="text-lg font-extrabold tracking-tight text-fg">
                        {c.despacho.heading}
                      </h2>
                      <StatusBadge status="prototipo" label={c.statusLabels.prototipo} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{c.despacho.sub}</p>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setErrPegar([]);
                          dlgPegarRef.current?.showModal();
                        }}
                        className="min-h-9 rounded-md border border-border bg-bg px-2.5 text-xs font-bold text-fg hover:bg-surface"
                      >
                        {c.despacho.pasteBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddError(false);
                          dlgAddRef.current?.showModal();
                        }}
                        className="min-h-9 rounded-md border border-border bg-bg px-2.5 text-xs font-bold text-fg hover:bg-surface"
                      >
                        {c.despacho.addBtn}
                      </button>
                      <label className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-border bg-bg px-2.5 text-xs font-bold text-fg hover:bg-surface">
                        <span>{c.despacho.importCsvBtn}</span>
                        <input
                          type="file"
                          accept=".csv,.txt"
                          onChange={handleCsvChange}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => dlgRestrRef.current?.showModal()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 text-xs font-bold text-fg hover:bg-surface"
                      >
                        <span>{c.despacho.restrictionsBtn}</span>
                        <span className="rounded-full border border-border bg-surface px-1.5 text-[11px]">
                          {totalRestrActivas}
                        </span>
                      </button>
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      <div className="rounded-md border border-border bg-bg p-2">
                        <b className="block text-lg leading-tight font-extrabold text-fg">
                          {paradas.length}
                        </b>
                        <span className="text-[11px] text-muted">{c.despacho.kpiStops}</span>
                      </div>
                      <div className="rounded-md border border-border bg-bg p-2">
                        <b className="block text-lg leading-tight font-extrabold text-fg">
                          {totalGuias}
                        </b>
                        <span className="text-[11px] text-muted">{c.despacho.kpiGuides}</span>
                      </div>
                      <div className="rounded-md border border-border bg-bg p-2">
                        <b className="block text-lg leading-tight font-extrabold text-fg">
                          {fixtures.vehiculos.length}
                        </b>
                        <span className="text-[11px] text-muted">{c.despacho.kpiVehicles}</span>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 rounded-md border border-alert-ok-border bg-alert-ok-bg px-2.5 py-1 text-[11px] font-bold text-success">
                      <span>{c.despacho.unlimitedTag}</span>
                      <span>{c.despacho.fleetCapacityTag}</span>
                    </div>

                    {homonimosActivos.length > 0 && (
                      <div className="mt-2.5 rounded-md border border-alert-info-border bg-alert-info-bg p-2.5 text-xs">
                        <strong className="block font-bold text-secondary-fg">
                          {c.despacho.homonymTitle}: {homonimosActivos.length}
                        </strong>
                        <div className="mt-1 space-y-0.5 text-fg">
                          {homonimosActivos.map((p) => (
                            <div key={p.id}>
                              «{p.mun}» → {p.mun}, Cundinamarca ({p.homonimo?.join(" / ")})
                            </div>
                          ))}
                        </div>
                        <span className="mt-1 block text-[11px] text-muted">
                          {c.despacho.homonymNote}
                        </span>
                      </div>
                    )}

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-fg">
                        {c.despacho.stopsHeading}{" "}
                        <span className="text-xs font-normal text-muted">
                          {optimizado ? c.despacho.orderOptimized : c.despacho.orderPlanilla}
                        </span>
                      </h3>
                      <button
                        type="button"
                        onClick={cargarEjemplo}
                        className="min-h-8 rounded-md border border-border bg-bg px-2 text-xs font-bold text-fg hover:bg-surface"
                      >
                        {c.despacho.loadExampleBtn}
                      </button>
                    </div>

                    <ol className="mt-2 grid gap-2">
                      {despachoList.length === 0 ? (
                        <li className="text-xs text-muted">{c.despacho.emptyList}</li>
                      ) : (
                        despachoList.map(({ p, n, v }) => (
                          <li
                            key={p.id}
                            className="grid grid-cols-[28px_1fr_auto] items-start gap-x-2.5 rounded-md border border-border bg-bg p-2.5"
                          >
                            <span
                              className={cn(
                                "grid h-7 w-7 place-items-center rounded-full text-xs font-extrabold text-bg",
                                optimizado ? routeBgClass[v.token] : "bg-muted",
                              )}
                            >
                              {n}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm leading-snug font-bold text-fg">
                                {p.cliente}
                              </div>
                              <div className="text-xs text-muted">
                                {p.dir}, {p.mun}
                              </div>
                              {renderChips(p)}
                            </div>
                            <div className="text-right text-xs text-muted">
                              <b className="block text-sm font-extrabold text-fg">{p.guias}</b>
                              <span>{c.despacho.guidesSuffix}</span>
                              <span className="block text-[11px] font-semibold">{v.id}</span>
                            </div>
                          </li>
                        ))
                      )}
                    </ol>

                    {/* CTA fija inferior */}
                    <div className="sticky -bottom-24 -mx-3.5 mt-3 bg-gradient-to-t from-surface via-surface to-transparent px-3.5 pt-3 pb-3">
                      <button
                        type="button"
                        onClick={() => optimizar()}
                        className="min-h-[52px] w-full rounded-md bg-primary px-4 text-base font-extrabold text-primary-fg shadow-sm hover:brightness-105"
                      >
                        {optimizado ? c.despacho.reoptimizeBtn : c.despacho.optimizeBtn}
                      </button>
                    </div>
                  </section>
                )}

                {/* 2. MAPA / RUTAS */}
                {vista === "mapa" && (
                  <section
                    aria-labelledby="t-mapa"
                    className="absolute inset-0 flex flex-col overflow-hidden"
                  >
                    <h2 id="t-mapa" className="sr-only">
                      {c.mapa.heading}
                    </h2>
                    {/* En móvil/teléfono va el mapa arriba y la hoja abajo; en desktop Split-View, aquí va la hoja completa porque el mapa está a la derecha */}
                    <div
                      className={cn(
                        "flex min-h-0 flex-1 flex-col",
                        desktopMode === "split" && "lg:hidden",
                      )}
                    >
                      {renderMapBox()}
                    </div>
                    <div
                      className={cn(
                        "z-10 -mt-3 max-h-[42%] overflow-y-auto rounded-t-2xl border-t border-border bg-bg px-3.5 pt-2 pb-4 shadow-lg",
                        desktopMode === "split" &&
                          "lg:mt-0 lg:max-h-none lg:flex-1 lg:rounded-none lg:border-t-0 lg:p-3.5 lg:shadow-none",
                      )}
                    >
                      <div
                        aria-hidden="true"
                        className={cn(
                          "mx-auto mb-2 h-1 w-10 rounded-full bg-border",
                          desktopMode === "split" && "lg:hidden",
                        )}
                      />
                      {renderRoutesSheet()}
                    </div>
                  </section>
                )}

                {/* 3. CONDUCTOR */}
                {vista === "conductor" && (
                  <section
                    aria-labelledby="t-conductor"
                    className="absolute inset-0 overflow-y-auto px-3.5 pt-3 pb-24"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        id="t-conductor"
                        className="text-lg font-extrabold tracking-tight text-fg"
                      >
                        {c.conductor.heading}
                      </h2>
                      <StatusBadge status="prototipo" label={c.statusLabels.prototipo} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{c.conductor.sub}</p>

                    <div
                      role="group"
                      aria-label={c.conductor.heading}
                      className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1"
                    >
                      {fixtures.vehiculos.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          aria-pressed={condVeh === v.id}
                          onClick={() => setCondVeh(v.id)}
                          className={cn(
                            "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold",
                            condVeh === v.id
                              ? "border-fg bg-fg text-bg"
                              : "border-border bg-bg text-fg",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn("h-2.5 w-2.5 rounded-full", routeBgClass[v.token])}
                          />
                          {v.id} · {v.zona}
                        </button>
                      ))}
                    </div>

                    {!online && (
                      <div className="mt-2 rounded-md border border-alert-warn-border bg-alert-warn-bg p-2.5 text-xs font-semibold text-warning">
                        ⚠ {c.conductor.offlineBanner} ({cola.length})
                      </div>
                    )}

                    {/* Banners de avisos oficiales para este vehículo */}
                    {avisosRecibidos
                      .map((id) => fixtures.alertas.find((a) => a.id === id))
                      .filter((a): a is NonNullable<typeof a> =>
                        Boolean(a?.mun && getAfectados(a.mun).some((x) => x.v.id === condVeh)),
                      )
                      .map((a) => (
                        <div
                          key={a.id}
                          className="mt-2 rounded-md border border-alert-danger-border bg-alert-danger-bg p-2.5 text-xs"
                        >
                          <strong className="block font-bold text-danger">🔔 {a.titulo}</strong>
                          <span className="text-fg">{a.det}</span>
                        </div>
                      ))}

                    {!optimizado ? (
                      <div className="mt-3 rounded-md border border-alert-warn-border bg-alert-warn-bg p-3 text-xs">
                        <strong className="block font-bold text-fg">
                          {c.conductor.noRoutesTitle}
                        </strong>
                        <p className="mt-0.5 text-muted">{c.conductor.noRoutesBody}</p>
                        <button
                          type="button"
                          onClick={() => setVista("despacho")}
                          className="mt-2 min-h-8 rounded-md bg-primary px-3 text-xs font-bold text-primary-fg"
                        >
                          {c.conductor.goToDispatchBtn}
                        </button>
                      </div>
                    ) : (
                      (() => {
                        const veh = fixtures.vehiculos.find((v) => v.id === condVeh)!;
                        const r = rutas?.[condVeh] || [];
                        const hechas = r
                          .slice(0, condIdx[condVeh] || 0)
                          .filter((id) => paradaPorId(id)?.estado === "entregada").length;
                        const pct = r.length ? (hechas / r.length) * 100 : 0;

                        if (!sigParada || !etasConductor) {
                          const finSim = simular([], ctx, condPos[condVeh], condReloj[condVeh]);
                          return (
                            <div className="mt-3 space-y-2">
                              <div className="flex justify-between text-xs text-muted">
                                <span>
                                  {veh.nombre} · {veh.placa}
                                </span>
                                <span>
                                  {hechas}/{r.length} {c.conductor.deliveriesUnit}
                                </span>
                              </div>
                              <div className="h-2 overflow-hidden rounded-full bg-border">
                                <div
                                  style={{ width: `${pct}%` }}
                                  className="h-full rounded-full bg-success transition-all"
                                />
                              </div>
                              <div className="rounded-md border border-alert-ok-border bg-alert-ok-bg p-3 text-xs">
                                <strong className="block font-bold text-success">
                                  {c.conductor.routeDoneTitle}
                                </strong>
                                <span className="text-fg">
                                  {c.conductor.routeDoneBody} {hora(finSim.fin)}.
                                </span>
                              </div>
                            </div>
                          );
                        }

                        const l0 = etasConductor.llegadas[0];
                        const tr = tramo(
                          idxCondActual
                            ? condPos[condVeh]!
                            : { ...fixtures.base, dif: 1, mun: "Funza" },
                          sigParada,
                          ctx,
                        );

                        return (
                          <div className="mt-3 space-y-3">
                            <div>
                              <div className="flex justify-between text-xs text-muted">
                                <span>
                                  {veh.nombre} · {veh.placa}
                                </span>
                                <span>
                                  {hechas}/{r.length} {c.conductor.deliveriesUnit}
                                </span>
                              </div>
                              <div className="mt-1 h-2 overflow-hidden rounded-full bg-border">
                                <div
                                  style={{ width: `${pct}%` }}
                                  className="h-full rounded-full bg-success transition-all"
                                />
                              </div>
                            </div>

                            <div className="rounded-2xl bg-fg p-4 text-bg shadow-md">
                              <div className="text-[11px] font-bold tracking-wider uppercase opacity-75">
                                {c.conductor.nextStopLabel} · {idxCondActual + 1} / {r.length}
                              </div>
                              <h3 className="mt-1 text-lg font-extrabold">{sigParada.cliente}</h3>
                              <p className="text-xs opacity-85">
                                {sigParada.dir}, {sigParada.mun}
                              </p>

                              <div className="mt-3 grid grid-cols-3 gap-2">
                                <div className="rounded-md bg-bg/10 p-2">
                                  <b className="block text-sm font-extrabold">
                                    {l0 ? hora(l0.eta) : "—"}
                                  </b>
                                  <span className="text-[10px] opacity-75">
                                    {c.conductor.etaLabel}
                                  </span>
                                </div>
                                <div className="rounded-md bg-bg/10 p-2">
                                  <b className="block text-sm font-extrabold">{km(tr.d)}</b>
                                  <span className="text-[10px] opacity-75">
                                    {c.conductor.distanceLabel}
                                  </span>
                                </div>
                                <div className="rounded-md bg-bg/10 p-2">
                                  <b className="block text-sm font-extrabold">{sigParada.guias}</b>
                                  <span className="text-[10px] opacity-75">
                                    {c.conductor.guidesLabel}
                                  </span>
                                </div>
                              </div>

                              <div className="mt-2">{renderChips(sigParada)}</div>

                              <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${sigParada.lat},${sigParada.lon}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-3 flex min-h-tap items-center justify-between gap-2 rounded-md bg-bg px-3 text-xs font-bold text-fg no-underline"
                              >
                                <span>{c.conductor.navButton}</span>
                                <StatusBadge status="prototipo" label={c.statusLabels.prototipo} />
                              </a>
                            </div>

                            {/* Botonera grande táctil para el conductor */}
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={handleEntregar}
                                className="col-span-2 min-h-14 rounded-md bg-success px-4 text-base font-extrabold text-bg"
                              >
                                {c.conductor.deliveredBtn}
                              </button>
                              <button
                                type="button"
                                onClick={handleNoEsta}
                                className="min-h-13 rounded-md border border-border bg-bg px-3 text-xs font-bold text-fg hover:bg-surface"
                              >
                                {c.conductor.absentBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() => dlgDirRef.current?.showModal()}
                                className="min-h-13 rounded-md border border-border bg-bg px-3 text-xs font-bold text-fg hover:bg-surface"
                              >
                                {c.conductor.changeAddressBtn}
                              </button>
                              <button
                                type="button"
                                onClick={handleNovedadVia}
                                className="col-span-2 min-h-13 rounded-md border border-alert-danger-border bg-bg px-4 text-sm font-extrabold text-danger hover:bg-alert-danger-bg"
                              >
                                {c.conductor.closedRoadBtn}
                              </button>
                            </div>

                            <div className="flex items-center justify-between text-xs">
                              <h3 className="font-bold text-fg">{c.conductor.nextStopsHeading}</h3>
                              <span className="text-muted">
                                {c.conductor.returnEtaPrefix} {hora(etasConductor.fin)}
                              </span>
                            </div>

                            <ol className="grid gap-1.5">
                              {etasConductor.llegadas.slice(1).map((l, k) => {
                                const q = paradaPorId(l.id);
                                if (!q) return null;
                                return (
                                  <li
                                    key={l.id}
                                    className="grid grid-cols-[22px_1fr_auto] items-center gap-2 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs"
                                  >
                                    <span
                                      className={cn(
                                        "grid h-5 w-5 place-items-center rounded-full text-[10px] font-extrabold text-bg",
                                        routeBgClass[veh.token],
                                      )}
                                    >
                                      {idxCondActual + k + 2}
                                    </span>
                                    <span className="truncate text-fg">
                                      {q.cliente} <span className="text-muted">· {q.mun}</span>
                                    </span>
                                    <span
                                      className={cn(
                                        "font-bold tabular-nums",
                                        l.atraso > 0 ? "text-danger" : "text-fg",
                                      )}
                                    >
                                      {hora(l.eta)}
                                    </span>
                                  </li>
                                );
                              })}
                            </ol>
                          </div>
                        );
                      })()
                    )}
                  </section>
                )}

                {/* 4. RESUMEN */}
                {vista === "resumen" && (
                  <section
                    aria-labelledby="t-resumen"
                    className="absolute inset-0 overflow-y-auto px-3.5 pt-3 pb-24"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 id="t-resumen" className="text-lg font-extrabold tracking-tight text-fg">
                        {c.resumen.heading}
                      </h2>
                      <StatusBadge status="prototipo" label={c.statusLabels.prototipo} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {online ? c.resumen.syncedSub : `${c.resumen.offlineSub} (${cola.length})`}
                    </p>

                    {!resumenTotales ? (
                      <div className="mt-3 rounded-md border border-alert-warn-border bg-alert-warn-bg p-3 text-xs">
                        <strong className="block font-bold text-fg">
                          {c.resumen.optimizeFirstTitle}
                        </strong>
                        <p className="mt-0.5 text-muted">{c.resumen.optimizeFirstBody}</p>
                        <button
                          type="button"
                          onClick={() => setVista("despacho")}
                          className="mt-2 min-h-8 rounded-md bg-primary px-3 text-xs font-bold text-primary-fg"
                        >
                          {c.resumen.goToDispatchBtn}
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <div className="rounded-md border border-border bg-bg p-2.5">
                            <span className="text-[11px] text-muted">{c.resumen.kpiKm}</span>
                            <b className="block text-xl font-extrabold text-fg">
                              {km(resumenTotales.b.km)}
                            </b>
                            <em className="text-xs font-bold not-italic text-success">
                              {resumenTotales.pk > 0 ? `−${resumenTotales.pk}%` : "="} (
                              {km(resumenTotales.a.km)})
                            </em>
                          </div>
                          <div className="rounded-md border border-border bg-bg p-2.5">
                            <span className="text-[11px] text-muted">{c.resumen.kpiHours}</span>
                            <b className="block text-xl font-extrabold text-fg">
                              {dur(resumenTotales.b.min)}
                            </b>
                            <em className="text-xs font-bold not-italic text-success">
                              {resumenTotales.pm > 0 ? `−${resumenTotales.pm}%` : "="} (
                              {dur(resumenTotales.a.min)})
                            </em>
                          </div>
                          <div className="rounded-md border border-border bg-bg p-2.5">
                            <span className="text-[11px] text-muted">{c.resumen.kpiLate}</span>
                            <b className="block text-xl font-extrabold text-fg">
                              {resumenTotales.b.fuera}
                            </b>
                            <em className="text-xs font-bold not-italic text-success">
                              ({resumenTotales.a.fuera})
                            </em>
                          </div>
                          <div className="rounded-md border border-border bg-bg p-2.5">
                            <span className="text-[11px] text-muted">{c.resumen.kpiDone}</span>
                            <b className="block text-xl font-extrabold text-fg">
                              {resumenTotales.entregadas}/{paradas.length}
                            </b>
                            <em className="text-[11px] font-semibold not-italic text-muted">
                              {c.resumen.reportedFromPhone}
                            </em>
                          </div>
                        </div>

                        <div className="mt-4 flex items-center justify-between text-xs">
                          <h3 className="font-bold text-fg">{c.resumen.perVehicleHeading}</h3>
                          <span className="text-muted">{c.resumen.lightBarLegend}</span>
                        </div>
                        <div className="mt-2 space-y-2 rounded-lg border border-border bg-bg p-3">
                          {fixtures.vehiculos.map((v) => {
                            const ra = simular(planRutas[v.id] || [], ctx);
                            const rb = simular((syncSnapshot?.rutas || rutas)?.[v.id] || [], ctx);
                            return (
                              <div key={v.id} className="text-xs">
                                <div className="flex justify-between">
                                  <span>
                                    <b>{v.id}</b> · {v.zona}
                                  </span>
                                  <span>
                                    {km(rb.km)} · {dur(rb.min)}
                                  </span>
                                </div>
                                <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-border">
                                  <div
                                    style={{
                                      width: `${(ra.km / resumenTotales.maxKm) * 100}%`,
                                    }}
                                    className="absolute inset-y-0 left-0 rounded-full bg-muted/30"
                                  />
                                  <div
                                    style={{
                                      width: `${(rb.km / resumenTotales.maxKm) * 100}%`,
                                    }}
                                    className={cn(
                                      "absolute inset-y-0 left-0 rounded-full",
                                      routeBgClass[v.token],
                                    )}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}

                    {/* Tabla comparativa Hoy vs Kaizen */}
                    <h3 className="mt-4 text-sm font-bold text-fg">{c.resumen.vsHeading}</h3>
                    <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-bg p-2">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-[10px] tracking-wider text-muted uppercase">
                            <th scope="col" className="py-1.5 pr-2">
                              {c.resumen.vsColFeature}
                            </th>
                            <th scope="col" className="py-1.5 pr-2">
                              {c.resumen.vsColCurrent}
                            </th>
                            <th scope="col" className="py-1.5">
                              {c.resumen.vsColKaizen}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {c.resumen.vsRows.map((row) => (
                            <tr key={row[0]} className="border-b border-border last:border-b-0">
                              <td className="py-1.5 pr-2 font-semibold text-fg">{row[0]}</td>
                              <td className="py-1.5 pr-2 text-muted">{row[1]}</td>
                              <td className="py-1.5 font-bold text-success">{row[2]}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="mt-1.5 text-[11px] text-muted">{c.resumen.vsFootnote}</p>
                    </div>

                    {/* Lo que pidió EYM */}
                    <h3 className="mt-4 text-sm font-bold text-fg">{c.resumen.requestedHeading}</h3>
                    <ul className="mt-2 grid gap-1.5">
                      {c.resumen.requestedItems.map((item) => (
                        <li
                          key={item.label}
                          className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg p-2.5 text-xs"
                        >
                          <span className="font-semibold text-fg">{item.label}</span>
                          <StatusBadge status={item.status} label={c.statusLabels[item.status]} />
                        </li>
                      ))}
                    </ul>

                    {/* Pendientes para versión final */}
                    <div className="mt-3 rounded-md border border-alert-info-border bg-alert-info-bg p-3 text-xs">
                      <strong className="block font-bold text-secondary-fg">
                        {c.resumen.pendingHeading}
                      </strong>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-fg">
                        {c.resumen.pendingItems.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  </section>
                )}

                {/* Overlay de carga */}
                {cargando && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="absolute inset-0 z-30 grid place-items-center bg-surface/85 text-center font-bold text-fg"
                  >
                    <div>
                      <div className="mx-auto mb-2.5 h-9 w-9 animate-spin rounded-full border-4 border-border border-t-primary" />
                      <span>{c.despacho.optimizingText}</span>
                    </div>
                  </div>
                )}

                {/* Toast flotante */}
                {toast && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="absolute top-3 right-3.5 left-3.5 z-40 rounded-md bg-fg px-3.5 py-2.5 text-xs font-semibold text-bg shadow-lg"
                  >
                    {toast}
                  </div>
                )}
              </div>
            </div>

            {/* Columna derecha en escritorio Split-View: Mapa siempre visible */}
            {desktopMode === "split" && (
              <div className="hidden min-h-0 flex-col lg:flex">{renderMapBox()}</div>
            )}
          </div>

          {/* Barra inferior de pestañas (móvil o modo Celular + Guía) */}
          <div
            role="tablist"
            aria-label={c.appHeader.title}
            className={cn(
              "grid grid-cols-4 border-t border-border bg-bg px-1.5 py-1.5",
              desktopMode === "split" && "lg:hidden",
            )}
          >
            {navTabs.map((t) => {
              const selected = vista === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setVista(t.id)}
                  className={cn(
                    "relative flex min-h-tap flex-col items-center justify-center gap-0.5 rounded-md px-1 text-[11px] font-semibold",
                    selected ? "bg-secondary text-primary" : "text-muted hover:text-fg",
                  )}
                >
                  {t.id === "despacho" && (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                    </svg>
                  )}
                  {t.id === "mapa" && (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
                    </svg>
                  )}
                  {t.id === "conductor" && (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="2" y="7" width="13" height="10" rx="1" />
                      <path d="M15 10h4l3 3v4h-7" />
                      <circle cx="6.5" cy="18" r="2" />
                      <circle cx="17.5" cy="18" r="2" />
                    </svg>
                  )}
                  {t.id === "resumen" && (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
                    </svg>
                  )}
                  <span>{t.label}</span>
                  {t.id === "conductor" && cola.length > 0 && (
                    <span className="absolute top-1 right-4 grid h-4 min-w-4 place-items-center rounded-full bg-warning px-1 text-[10px] font-bold text-bg">
                      {cola.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* MODAL 1: PEGAR DIRECCIONES */}
          <dialog
            ref={dlgPegarRef}
            aria-labelledby="tPegar"
            className="m-auto w-full max-w-[400px] rounded-2xl border-0 bg-bg p-0 text-fg shadow-2xl backdrop:bg-fg/45"
          >
            <form onSubmit={handlePegarSubmit} className="grid gap-3 p-4">
              <h2 id="tPegar" className="text-lg font-extrabold">
                {c.modales.pasteTitle}
              </h2>
              <p className="text-xs text-muted">{c.modales.pasteHelp}</p>
              <label className="grid gap-1 text-xs font-bold">
                <span>{c.modales.pasteLabel}</span>
                <textarea
                  rows={6}
                  spellCheck={false}
                  value={txtPegar}
                  onChange={(e) => setTxtPegar(e.target.value)}
                  className="w-full rounded-md border border-border bg-bg p-2.5 text-xs font-normal text-fg"
                />
              </label>
              {errPegar.length > 0 && (
                <div className="grid gap-0.5 text-xs font-semibold text-danger">
                  {errPegar.map((err) => (
                    <span key={err}>{err}</span>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="min-h-tap flex-1 rounded-md bg-primary px-4 text-sm font-bold text-primary-fg"
                >
                  {c.modales.pasteSubmit}
                </button>
                <button
                  type="button"
                  onClick={() => dlgPegarRef.current?.close()}
                  className="min-h-tap rounded-md border border-border bg-bg px-4 text-sm font-bold text-fg"
                >
                  {c.modales.cancel}
                </button>
              </div>
            </form>
          </dialog>

          {/* MODAL 2: RESTRICCIONES */}
          <dialog
            ref={dlgRestrRef}
            aria-labelledby="tRestr"
            className="m-auto w-full max-w-[400px] rounded-2xl border-0 bg-bg p-0 text-fg shadow-2xl backdrop:bg-fg/45"
          >
            <div className="grid gap-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 id="tRestr" className="text-lg font-extrabold">
                  {c.modales.restrictionsTitle}
                </h2>
                <StatusBadge status="prototipo" label={c.statusLabels.prototipo} />
              </div>
              <p className="text-xs text-muted">{c.modales.restrictionsHelp}</p>

              <div className="grid gap-2">
                {restricciones.map((r) => (
                  <label
                    key={r.id}
                    className="grid cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 rounded-md border border-border p-3"
                  >
                    <b className="text-xs font-bold text-fg">{r.nombre}</b>
                    <span className="col-start-1 text-[11px] text-muted">{r.det}</span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={r.activa}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const next = restricciones.map((item) =>
                          item.id === r.id ? { ...item, activa: checked } : item,
                        );
                        setRestricciones(next);
                        const nextActivas = new Set(next.filter((x) => x.activa).map((x) => x.id));
                        const antes = optimizado && rutas ? totales(rutas, ctx) : null;
                        const res = reoptimizarCon(nextActivas, cierresExtra);
                        if (antes && res) {
                          const d = totales(res.nextRutas, res.localCtx);
                          avisar(
                            `${checked ? "Restricción activada" : "Restricción quitada"}: rutas recalculadas (${
                              d.km >= antes.km ? "+" : ""
                            }${Math.round(d.km - antes.km)} km, ${
                              d.min >= antes.min ? "+" : "−"
                            }${dur(Math.abs(d.min - antes.min))}).`,
                          );
                        }
                        if (r.id === "cierreSimijaca" && checked) marcarPaso(2);
                      }}
                      className="col-start-2 row-span-2 row-start-1 h-6 w-11 accent-primary"
                    />
                  </label>
                ))}

                {[...cierresExtra].map((m) => (
                  <label
                    key={m}
                    className="grid cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 rounded-md border border-border p-3"
                  >
                    <b className="text-xs font-bold text-fg">
                      {c.modales.driverIncidentPrefix}
                      {m}
                    </b>
                    <span className="col-start-1 text-[11px] text-muted">
                      {c.modales.driverIncidentDesc}
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked
                      onChange={() => {
                        const nextCierres = new Set(cierresExtra);
                        nextCierres.delete(m);
                        setCierresExtra(nextCierres);
                        reoptimizarCon(activasSet, nextCierres);
                      }}
                      className="col-start-2 row-span-2 row-start-1 h-6 w-11 accent-primary"
                    />
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled
                  className="min-h-9 rounded-md border border-border px-3 text-xs font-bold text-muted opacity-60"
                >
                  {c.modales.drawZoneBtn}
                </button>
                <StatusBadge status="pendiente" label={c.statusLabels.pendiente} />
              </div>

              <button
                type="button"
                onClick={() => dlgRestrRef.current?.close()}
                className="min-h-tap rounded-md bg-primary px-4 text-sm font-bold text-primary-fg"
              >
                {c.modales.done}
              </button>
            </div>
          </dialog>

          {/* MODAL 3: AVISOS DE MOVILIDAD */}
          <dialog
            ref={dlgAvisosRef}
            aria-labelledby="tAvisos"
            className="m-auto w-full max-w-[400px] rounded-2xl border-0 bg-bg p-0 text-fg shadow-2xl backdrop:bg-fg/45"
          >
            <div className="grid max-h-[85vh] gap-3 overflow-y-auto p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 id="tAvisos" className="text-lg font-extrabold">
                  {c.modales.alertsTitle}
                </h2>
                <StatusBadge status="prototipo" label={c.statusLabels.prototipo} />
              </div>
              <p className="text-xs text-muted">{c.modales.alertsHelp}</p>

              <div className="grid gap-2">
                {avisosRecibidos.length === 0 ? (
                  <p className="text-xs text-muted">{c.modales.alertsEmpty}</p>
                ) : (
                  avisosRecibidos.map((id) => {
                    const a = fixtures.alertas.find((item) => item.id === id);
                    if (!a) return null;
                    const af = getAfectados(a.mun);
                    const yaAplicado = avisosAplicados.has(a.id);
                    const esAplicable = Boolean(a.restrId || a.cierreMun);
                    return (
                      <div
                        key={a.id}
                        className="grid gap-1.5 rounded-md border border-border p-3 text-xs"
                      >
                        <span className="text-[10px] font-bold tracking-wider text-muted uppercase">
                          {a.fuente}
                        </span>
                        <b className="text-sm text-fg">{a.titulo}</b>
                        <p className="text-muted">{a.det}</p>
                        <div className="flex flex-wrap gap-1">
                          {af.length > 0 ? (
                            af.map((x) => (
                              <span
                                key={x.v.id}
                                className="rounded-full border border-alert-danger-border bg-alert-danger-bg px-2 py-0.5 text-[11px] font-bold text-danger"
                              >
                                {x.v.id}: {x.n} {c.mapa.stopsUnit}
                              </span>
                            ))
                          ) : (
                            <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted">
                              {c.modales.noRouteImpactChip}
                            </span>
                          )}
                        </div>
                        {esAplicable &&
                          (yaAplicado ? (
                            <span className="justify-self-start rounded-full border border-alert-ok-border bg-alert-ok-bg px-2 py-0.5 text-[11px] font-bold text-success">
                              {c.modales.appliedAlertChip}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => aplicarAviso(a.id)}
                              className="min-h-8 justify-self-start rounded-md bg-primary px-3 text-xs font-bold text-primary-fg"
                            >
                              {c.modales.applyAlertBtn}
                            </button>
                          ))}
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => llegaAviso()}
                className="min-h-9 rounded-md border border-border bg-bg px-3 text-xs font-bold text-fg hover:bg-surface"
              >
                {c.modales.simulateAlertBtn}
              </button>

              <div className="rounded-md border border-alert-info-border bg-alert-info-bg p-2.5 text-xs">
                <strong className="block font-bold text-secondary-fg">
                  {c.modales.alertsFutureTitle}
                </strong>
                <span className="text-fg">{c.modales.alertsFutureBody} </span>
                <StatusBadge status="pendiente" label={c.statusLabels.pendiente} />
              </div>

              <button
                type="button"
                onClick={() => dlgAvisosRef.current?.close()}
                className="min-h-tap rounded-md bg-primary px-4 text-sm font-bold text-primary-fg"
              >
                {c.modales.done}
              </button>
            </div>
          </dialog>

          {/* MODAL 4: CAMBIÓ LA DIRECCIÓN */}
          <dialog
            ref={dlgDirRef}
            aria-labelledby="tDir"
            className="m-auto w-full max-w-[400px] rounded-2xl border-0 bg-bg p-0 text-fg shadow-2xl backdrop:bg-fg/45"
          >
            <form onSubmit={handleAplicarCambioDir} className="grid gap-3 p-4">
              <h2 id="tDir" className="text-lg font-extrabold">
                {c.modales.newDirTitle}
              </h2>
              {sigParada && (
                <p className="text-xs text-muted">
                  {sigParada.dir}, {sigParada.mun}
                </p>
              )}
              <label className="grid gap-1 text-xs font-bold">
                <span>{c.modales.newDirInputLabel}</span>
                <input
                  type="text"
                  value={nuevaDir}
                  onChange={(e) => setNuevaDir(e.target.value)}
                  className="min-h-tap rounded-md border border-border bg-bg px-3 text-sm font-normal text-fg"
                />
              </label>
              <label className="grid gap-1 text-xs font-bold">
                <span>{c.modales.newDirMunLabel}</span>
                <select
                  value={nuevoMun}
                  onChange={(e) => setNuevoMun(e.target.value)}
                  className="min-h-tap rounded-md border border-border bg-bg px-3 text-sm font-normal text-fg"
                >
                  {Object.keys(fixtures.municipios)
                    .sort()
                    .map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                </select>
              </label>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="min-h-tap flex-1 rounded-md bg-primary px-4 text-sm font-bold text-primary-fg"
                >
                  {c.modales.recalculateBtn}
                </button>
                <button
                  type="button"
                  onClick={() => dlgDirRef.current?.close()}
                  className="min-h-tap rounded-md border border-border bg-bg px-4 text-sm font-bold text-fg"
                >
                  {c.modales.cancel}
                </button>
              </div>
            </form>
          </dialog>

          {/* MODAL 5: AÑADIR PARADA MANUAL */}
          <dialog
            ref={dlgAddRef}
            aria-labelledby="tAdd"
            className="m-auto w-full max-w-[400px] rounded-2xl border-0 bg-bg p-0 text-fg shadow-2xl backdrop:bg-fg/45"
          >
            <form onSubmit={handleAddStopSubmit} className="grid gap-3 p-4">
              <h2 id="tAdd" className="text-lg font-extrabold">
                {c.modales.addTitle}
              </h2>
              <label className="grid gap-1 text-xs font-bold">
                <span>{c.modales.addClientLabel}</span>
                <input
                  type="text"
                  value={addClient}
                  onChange={(e) => {
                    setAddClient(e.target.value);
                    setAddError(false);
                  }}
                  placeholder={c.modales.addClientPlaceholder}
                  className="min-h-tap rounded-md border border-border bg-bg px-3 text-sm font-normal text-fg"
                />
              </label>
              <label className="grid gap-1 text-xs font-bold">
                <span>{c.modales.addAddressLabel}</span>
                <input
                  type="text"
                  value={addAddress}
                  onChange={(e) => {
                    setAddAddress(e.target.value);
                    setAddError(false);
                  }}
                  placeholder={c.modales.addAddressPlaceholder}
                  className="min-h-tap rounded-md border border-border bg-bg px-3 text-sm font-normal text-fg"
                />
              </label>
              <div className="grid grid-cols-[1fr_92px] gap-2">
                <label className="grid gap-1 text-xs font-bold">
                  <span>{c.modales.addMunLabel}</span>
                  <select
                    value={addMun}
                    onChange={(e) => setAddMun(e.target.value)}
                    className="min-h-tap rounded-md border border-border bg-bg px-3 text-sm font-normal text-fg"
                  >
                    {Object.keys(fixtures.municipios)
                      .sort()
                      .map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-bold">
                  <span>{c.modales.addGuidesLabel}</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={addGuides}
                    onChange={(e) => setAddGuides(Math.max(1, Number(e.target.value) || 1))}
                    className="min-h-tap rounded-md border border-border bg-bg px-3 text-sm font-normal text-fg"
                  />
                </label>
              </div>
              {addError && (
                <p className="text-xs font-semibold text-danger">{c.modales.addError}</p>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="min-h-tap flex-1 rounded-md bg-primary px-4 text-sm font-bold text-primary-fg"
                >
                  {c.modales.addSubmit}
                </button>
                <button
                  type="button"
                  onClick={() => dlgAddRef.current?.close()}
                  className="min-h-tap rounded-md border border-border bg-bg px-4 text-sm font-bold text-fg"
                >
                  {c.modales.cancel}
                </button>
              </div>
            </form>
          </dialog>

          {/* MODAL 6: GUÍA DE DEMO (8 PASOS) */}
          <dialog
            ref={dlgGuideRef}
            aria-labelledby="tGuiaModal"
            className="m-auto w-full max-w-[460px] rounded-2xl border-0 bg-surface p-0 text-fg shadow-2xl backdrop:bg-fg/45"
          >
            <div className="grid max-h-[85vh] gap-3 overflow-y-auto p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 id="tGuiaModal" className="text-lg font-extrabold">
                  {c.guia.heading}
                </h2>
                <button
                  type="button"
                  onClick={() => dlgGuideRef.current?.close()}
                  className="min-h-9 rounded-md border border-border bg-bg px-3 text-xs font-bold text-fg"
                >
                  {c.modales.done}
                </button>
              </div>
              <p className="text-xs text-muted">{c.guia.lead}</p>
              {renderGuideSteps()}
            </div>
          </dialog>
        </div>
      </div>
    </div>
  );
}
