import { getDefaultConfig } from "expo/metro-config";

const config = getDefaultConfig(import.meta.dirname);

// Expo Router convierte en ruta todo archivo de app/: los tests que viven ahí
// (app/(tabs)/tabs.test.tsx) no deben entrar en el bundle.
const testsInAppDir = /[\\/]apps[\\/]mobile[\\/]app[\\/].*\.test\.[jt]sx?$/;
const blockList = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(blockList) ? blockList : blockList ? [blockList] : []),
  testsInAppDir,
];

// Los paquetes del workspace (@app/shared, @app/contracts) son TypeScript con
// imports relativos de estilo ESM (`./version.js`). Metro no traduce `.js` a
// `.ts`: aquí se quita el sufijo para que resuelva el archivo fuente.
const workspacePackageSource = /[\\/]packages[\\/][^\\/]+[\\/]src[\\/]/;
const relativeJsImport = /^\.{1,2}\/.*\.js$/;
const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstreamResolveRequest ?? context.resolveRequest;
  if (relativeJsImport.test(moduleName) && workspacePackageSource.test(context.originModulePath)) {
    return resolve(context, moduleName.slice(0, -".js".length), platform);
  }
  return resolve(context, moduleName, platform);
};

export default config;
