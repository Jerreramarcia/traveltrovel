export default {
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.tsx"],
  // @app/shared y @app/contracts importan con sufijo `.js` (estilo ESM de TS);
  // Jest debe resolver `./x.js` al `./x.ts` del código fuente.
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
};
