// En web (maqueta) no se carga Skia: la herramienta se ve, pero no produce ninguna foto.

/** Con las medidas de una foto apaisada: en la maqueta no hay imagen que medir. */
export function loadBlurSource(...[, , url]: [profileId: string, id: string, url: string]) {
  return Promise.resolve({ uri: url, width: 2048, height: 1536 });
}

export function discardBlurFile(): void {
  // En web no se escribe ningún fichero.
}

export function renderBlurred(): Promise<string> {
  return Promise.reject(new Error("Difuminar solo funciona en el móvil"));
}
