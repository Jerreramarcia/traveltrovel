export default {
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.tsx"],
  // @app/shared y @app/contracts importan con sufijo `.js` (estilo ESM de TS);
  // Jest debe resolver `./x.js` al `./x.ts` del código fuente.
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  // Los tests de la maqueta importan los esquemas de respuesta de `@app/contracts`, que cargan
  // `hono` (solo ESM): se transforma como el resto de paquetes que ya se transforman.
  transformIgnorePatterns: [
    "/node_modules/(?!(.pnpm|hono|@hono|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation))",
    "/node_modules/react-native-reanimated/plugin/",
    "/node_modules/@react-native/babel-preset/",
  ],
};
