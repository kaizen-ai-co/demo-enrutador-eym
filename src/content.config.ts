import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { enrutadorSchema, pageSchema } from "./content/schemas";

// Páginas estáticas (404).
const pages = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/pages" }),
  schema: pageSchema,
});

// Contenido editable de la demo Enrutador Kaizen para EYM.
const enrutador = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/enrutador" }),
  schema: enrutadorSchema,
});

export const collections = { pages, enrutador };
