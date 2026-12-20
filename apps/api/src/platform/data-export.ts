/** Contexto con el que cada módulo exporta sus datos de una persona. */
export type DataExportContext = { profileId: string; authId: string };

export type DataExporter = (ctx: DataExportContext) => Promise<unknown>;

/**
 * Registro de secciones de la descarga de datos: cada módulo registra la suya y `perfil` las junta.
 * Una sección que falla hace fallar la descarga entera: un archivo a medias engañaría a la persona.
 */
export interface DataExportRegistry {
  register(section: string, exporter: DataExporter): void;
  collect(ctx: DataExportContext): Promise<Record<string, unknown>>;
}

export function createDataExportRegistry(): DataExportRegistry {
  const exporters = new Map<string, DataExporter>();
  return {
    register(section, exporter) {
      if (exporters.has(section)) {
        throw new Error(`data export section already registered: ${section}`);
      }
      exporters.set(section, exporter);
    },
    async collect(ctx) {
      const entries = await Promise.all(
        [...exporters].map(async ([section, exporter]) => [section, await exporter(ctx)] as const),
      );
      return Object.fromEntries(entries);
    },
  };
}
