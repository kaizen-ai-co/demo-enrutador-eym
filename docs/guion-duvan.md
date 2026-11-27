# Guion de la demo · Enrutador Kaizen para EYM Transporte (Sáb 28 · 12:00 m.)

**Objetivo:** que Jorge vea exactamente el flujo que ya usa todos los días en su enrutador actual, comprobando en vivo cómo Kaizen resuelve los límites actuales: 32 paradas en 22 municipios de Cundinamarca, 5 vehículos a la vez, restricciones reales, novedades del conductor, modo sin señal y avisos oficiales de movilidad.

**Antes de empezar:** en escritorio se ve la guía de 8 pasos a la izquierda y el celular a la derecha; en celular ocupa toda la pantalla. Di una vez: «Todo lo que va a ver son datos ficticios de Cundinamarca; es un prototipo para la reunión».

| #   | Dónde                  | Qué haces                                                                       | Qué dices                                                                                                                                     |
| --- | ---------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Despacho**           | Muestra las 32 paradas en 22 municipios y los avisos de La Vega / Granada.      | «Es el mismo flujo que ya usa: pega direcciones o sube la planilla, sin tope de 20 paradas y sin confundir municipios fuera de Cundinamarca.» |
| 2   | **Optimizar rutas**    | Pulsa **Optimizar rutas** → pasa a **Rutas (Mapa)**.                            | «En un clic reparte las 32 paradas en los 5 vehículos respetando capacidad de guías y ordenando los horarios.»                                |
| 3   | **Restricciones**      | Abre **Restricciones** → activa _Cierre vía Ubaté–Simijaca_ (o paso 3 en guía). | «Al activar el cierre de Simijaca o tener en cuenta la zona azul de Zipaquirá y camiones en Fusagasugá, todas las rutas se recalculan solas.» |
| 4   | **Conductor**          | Ve a **Conductor (V3)** → pulsa _Cliente no está_ o _Reportar vía cerrada_.     | «Si el cliente no está o hay vía cerrada en la calle, el conductor reporta en un toque y se recalcula la hora de llegada.»                    |
| 5   | **Sin señal + Avisos** | Activa _Sin señal_, marca una entrega, reconecta y abre la campana de avisos.   | «Si se queda sin señal, sigue operando en el celular y sincroniza al volver; además llegan avisos oficiales de movilidad.»                    |
| 6   | **Resumen**            | Muestra la comparación **Planilla vs. Optimizada** y la tabla contra lo actual. | «Aquí ve los km y horas ahorradas por vehículo y lo que queda pendiente para conectar con sus sistemas.»                                      |

**Estado honesto (dilo si pregunta):** el flujo y el optimizador heurístico son un **prototipo** con datos ficticios (distancias en línea recta corregida por terreno); el cálculo sobre malla vial real (OSRM/Valhalla), las fuentes oficiales en tiempo real y la integración con SIIGO/rastreo están **pendientes** para la implementación.
