import { z } from "astro/zod";

/** Esquemas del contenido. Todo texto, precio, lista o imagen visible pasa por aquí. */

export const linkSchema = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
});

export const imageSchema = z.object({
  src: z.string().min(1),
  alt: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const siteConfigSchema = z.object({
  name: z.string().min(1),
  url: z.url(),
  lang: z.string().default("es-CO"),
  locale: z.string().default("es_CO"),
  description: z.string().min(1).max(160),
  ogImage: imageSchema,
  logo: imageSchema.optional(),
  fontStylesheet: z.url().optional(),
  skipLinkLabel: z.string().min(1),
  menuLabel: z.string().min(1),
  nav: z.array(linkSchema),
  footer: z.object({
    text: z.string(),
    links: z.array(linkSchema),
  }),
});

// ---- Secciones reutilizables (para páginas estáticas como 404) ----

const base = { id: z.string().regex(/^[a-z0-9-]+$/) };

export const heroSchema = z.object({
  type: z.literal("hero"),
  ...base,
  heading: z.string().min(1),
  subheading: z.string().min(1),
  primaryCta: linkSchema,
  secondaryCta: linkSchema.optional(),
});

export const featuresSchema = z.object({
  type: z.literal("features"),
  ...base,
  heading: z.string().min(1),
  intro: z.string().optional(),
  items: z.array(z.object({ title: z.string().min(1), description: z.string().min(1) })).min(1),
});

export const pricingSchema = z.object({
  type: z.literal("pricing"),
  ...base,
  heading: z.string().min(1),
  intro: z.string().optional(),
  plans: z
    .array(
      z.object({
        name: z.string().min(1),
        price: z.string().min(1),
        period: z.string().optional(),
        features: z.array(z.string()).min(1),
        cta: linkSchema,
        highlighted: z.boolean().default(false),
      }),
    )
    .min(1),
  note: z.string().optional(),
});

export const testimonialsSchema = z.object({
  type: z.literal("testimonials"),
  ...base,
  heading: z.string().min(1),
  items: z
    .array(z.object({ quote: z.string().min(1), author: z.string().min(1), role: z.string() }))
    .min(1),
});

export const faqSchema = z.object({
  type: z.literal("faq"),
  ...base,
  heading: z.string().min(1),
  items: z.array(z.object({ question: z.string().min(1), answer: z.string().min(1) })).min(1),
});

export const ctaSchema = z.object({
  type: z.literal("cta"),
  ...base,
  heading: z.string().min(1),
  text: z.string().min(1),
  cta: linkSchema,
});

export const sectionSchema = z.discriminatedUnion("type", [
  heroSchema,
  featuresSchema,
  pricingSchema,
  testimonialsSchema,
  faqSchema,
  ctaSchema,
]);

export const pageSchema = z.object({
  title: z.string().min(1).max(60),
  description: z.string().min(1).max(160),
  ogImage: imageSchema.optional(),
  noindex: z.boolean().default(false),
  sections: z.array(sectionSchema).min(1),
});

// ---- Demo del Enrutador Kaizen para EYM ----

export const featureStatus = z.enum(["disponible", "prototipo", "pendiente"]);

export const enrutadorSchema = z.object({
  title: z.string().min(1).max(60),
  description: z.string().min(1).max(160),
  statusLabels: z.record(featureStatus, z.string()),
  guia: z.object({
    brand: z.string().min(1),
    heading: z.string().min(1),
    lead: z.string().min(1),
    fictionalPill: z.string().min(1),
    footerNote: z.string().min(1),
    showButton: z.string().min(1),
    steps: z.array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        detail: z.string().min(1),
      }),
    ),
  }),
  appHeader: z.object({
    title: z.string().min(1),
    fictionalRibbon: z.string().min(1),
    alertsAria: z.string().min(1),
    connectionTitle: z.string().min(1),
    online: z.string().min(1),
    offline: z.string().min(1),
    layoutDesktopBtn: z.string().min(1),
    layoutMobileBtn: z.string().min(1),
    guideToggleBtn: z.string().min(1),
    subtitles: z.object({
      despacho: z.string().min(1),
      mapa: z.string().min(1),
      conductor: z.string().min(1),
      resumen: z.string().min(1),
    }),
  }),
  tabs: z.object({
    despacho: z.string().min(1),
    mapa: z.string().min(1),
    conductor: z.string().min(1),
    resumen: z.string().min(1),
  }),
  despacho: z.object({
    heading: z.string().min(1),
    sub: z.string().min(1),
    pasteBtn: z.string().min(1),
    addBtn: z.string().min(1),
    importCsvBtn: z.string().min(1),
    restrictionsBtn: z.string().min(1),
    kpiStops: z.string().min(1),
    kpiGuides: z.string().min(1),
    kpiVehicles: z.string().min(1),
    unlimitedTag: z.string().min(1),
    fleetCapacityTag: z.string().min(1),
    stopsHeading: z.string().min(1),
    orderPlanilla: z.string().min(1),
    orderOptimized: z.string().min(1),
    loadExampleBtn: z.string().min(1),
    emptyList: z.string().min(1),
    optimizeBtn: z.string().min(1),
    reoptimizeBtn: z.string().min(1),
    optimizingText: z.string().min(1),
    homonymTitle: z.string().min(1),
    homonymNote: z.string().min(1),
    guidesSuffix: z.string().min(1),
  }),
  mapa: z.object({
    heading: z.string().min(1),
    svgAria: z.string().min(1),
    filterAll: z.string().min(1),
    schematicLabel: z.string().min(1),
    modePlan: z.string().min(1),
    modeOpt: z.string().min(1),
    modeOsmToggle: z.string().min(1),
    modeSvgToggle: z.string().min(1),
    sheetPlanTitle: z.string().min(1),
    sheetOptTitle: z.string().min(1),
    notOptimizedTitle: z.string().min(1),
    notOptimizedBody: z.string().min(1),
    optimizeNowBtn: z.string().min(1),
    stopsUnit: z.string().min(1),
    guidesUnit: z.string().min(1),
    outOfWindowSuffix: z.string().min(1),
    returnToBase: z.string().min(1),
    tapVehicleHint: z.string().min(1),
    baseLabel: z.string().min(1),
    bogotaLabel: z.string().min(1),
    closureLabel: z.string().min(1),
    incidentLabel: z.string().min(1),
    legendBlueZone: z.string().min(1),
    legendTrucks: z.string().min(1),
    legendClosed: z.string().min(1),
    osmNote: z.string().min(1),
  }),
  conductor: z.object({
    heading: z.string().min(1),
    sub: z.string().min(1),
    offlineBanner: z.string().min(1),
    noRoutesTitle: z.string().min(1),
    noRoutesBody: z.string().min(1),
    goToDispatchBtn: z.string().min(1),
    deliveriesUnit: z.string().min(1),
    routeDoneTitle: z.string().min(1),
    routeDoneBody: z.string().min(1),
    nextStopLabel: z.string().min(1),
    etaLabel: z.string().min(1),
    distanceLabel: z.string().min(1),
    guidesLabel: z.string().min(1),
    navButton: z.string().min(1),
    deliveredBtn: z.string().min(1),
    absentBtn: z.string().min(1),
    changeAddressBtn: z.string().min(1),
    closedRoadBtn: z.string().min(1),
    nextStopsHeading: z.string().min(1),
    returnEtaPrefix: z.string().min(1),
    retryChip: z.string().min(1),
  }),
  resumen: z.object({
    heading: z.string().min(1),
    syncedSub: z.string().min(1),
    offlineSub: z.string().min(1),
    optimizeFirstTitle: z.string().min(1),
    optimizeFirstBody: z.string().min(1),
    goToDispatchBtn: z.string().min(1),
    kpiKm: z.string().min(1),
    kpiHours: z.string().min(1),
    kpiLate: z.string().min(1),
    kpiDone: z.string().min(1),
    reportedFromPhone: z.string().min(1),
    perVehicleHeading: z.string().min(1),
    lightBarLegend: z.string().min(1),
    vsHeading: z.string().min(1),
    vsColFeature: z.string().min(1),
    vsColCurrent: z.string().min(1),
    vsColKaizen: z.string().min(1),
    vsFootnote: z.string().min(1),
    vsRows: z.array(z.tuple([z.string(), z.string(), z.string()])),
    requestedHeading: z.string().min(1),
    requestedItems: z.array(z.object({ label: z.string(), status: featureStatus })),
    pendingHeading: z.string().min(1),
    pendingItems: z.array(z.string()),
  }),
  modales: z.object({
    pasteTitle: z.string().min(1),
    pasteHelp: z.string().min(1),
    pasteLabel: z.string().min(1),
    pasteSubmit: z.string().min(1),
    cancel: z.string().min(1),
    done: z.string().min(1),
    restrictionsTitle: z.string().min(1),
    restrictionsHelp: z.string().min(1),
    drawZoneBtn: z.string().min(1),
    driverIncidentPrefix: z.string().min(1),
    driverIncidentDesc: z.string().min(1),
    alertsTitle: z.string().min(1),
    alertsHelp: z.string().min(1),
    alertsEmpty: z.string().min(1),
    simulateAlertBtn: z.string().min(1),
    applyAlertBtn: z.string().min(1),
    appliedAlertChip: z.string().min(1),
    noRouteImpactChip: z.string().min(1),
    alertsFutureTitle: z.string().min(1),
    alertsFutureBody: z.string().min(1),
    newDirTitle: z.string().min(1),
    newDirInputLabel: z.string().min(1),
    newDirMunLabel: z.string().min(1),
    recalculateBtn: z.string().min(1),
    addTitle: z.string().min(1),
    addClientLabel: z.string().min(1),
    addClientPlaceholder: z.string().min(1),
    addAddressLabel: z.string().min(1),
    addAddressPlaceholder: z.string().min(1),
    addMunLabel: z.string().min(1),
    addGuidesLabel: z.string().min(1),
    addSubmit: z.string().min(1),
    addError: z.string().min(1),
  }),
});

export type SiteConfig = z.infer<typeof siteConfigSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type EnrutadorContent = z.infer<typeof enrutadorSchema>;
export type FeatureStatus = z.infer<typeof featureStatus>;
