# ADR 0002 · Convenciones de código

- **Estado:** aceptado
- **Fecha:** 2026-12-19

## Contexto

El repo lo desarrollan una persona y agentes de IA. Sin reglas escritas, el idioma de los nombres, los mensajes de commit y el ámbito de los paquetes derivan con el tiempo. Esta decisión fija las convenciones de la fase 0 para que cualquier tarea las aplique igual.

## Decisión

- **Identificadores en inglés:** tipos, funciones, variables, tablas y columnas.
- **Módulos y esquemas de Postgres en español:** `sistema`, `viajes`… como aprobó el diseño.
- **Textos de UI en español**, siempre mediante i18n (nunca literales en los componentes). La documentación también va en español.
- **Commits:** Conventional Commits, terminados con el trailer `Co-Authored-By`. Se hacen por ruta explícita (`git add -- <rutas>`), nunca con `git add -A` ni `git commit -a`.
- **Ámbito de paquetes neutro:** `@app/*` (`@app/config`, `@app/shared`, `@app/contracts`, `@app/ui`, `@app/api`, `@app/mobile`, `@app/boundaries`). El nombre del producto no aparece en los paquetes.
- **Nombre visible:** sale solo de `APP_NAME` en `apps/mobile/src/config.ts`. `TravelTrovel` es un nombre provisional.
- **TypeScript:** `strict` y `noUncheckedIndexedAccess`. `any` está prohibido por ESLint salvo con un comentario que lo justifique.
- **Logs de la API:** el logger propio escribe una línea JSON en la consola (`createConsoleLogger`) en lugar de usar pino, porque pino no funciona bien en Cloudflare Workers.
- **Finales de línea LF** (`.gitattributes` y `.editorconfig`).
- **Calidad compartida:** `@app/config` exporta `tsconfig.base.json`, la config de ESLint (`typescript-eslint` en `strict-type-checked`) y la de Prettier.

## Consecuencias

- Renombrar el producto solo toca `APP_NAME` y los textos de i18n: el `slug` y el `scheme` de `app.config.ts` son la constante fija `traveltrovel` (EAS liga el proyecto a owner+slug) y no cambian al renombrar.
- Un cambio de convención requiere un ADR nuevo que sustituya a este.
