import { colors } from "@app/ui";
import { RefreshControl, type RefreshControlProps } from "react-native";

/**
 * `RefreshControl` con el verde de la marca, para el «deslizar para recargar» de las listas.
 * Deja pasar el resto de props: en Android y en web el `ScrollView` clona este control con su
 * estilo y le mete dentro el scroll; sin ese estilo el contenido se queda sin alto.
 */
export function AppRefreshControl({
  refreshing,
  onRefresh,
  ...rest
}: Omit<RefreshControlProps, "refreshing" | "onRefresh"> & {
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <RefreshControl
      {...rest}
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={colors.accent}
      colors={[colors.accent]}
    />
  );
}
