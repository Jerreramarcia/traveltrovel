import { colors } from "@app/ui";
import { RefreshControl } from "react-native";

/** `RefreshControl` con el verde de la marca, para el «deslizar para recargar» de las listas. */
export function AppRefreshControl({
  refreshing,
  onRefresh,
}: {
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={colors.accent}
      colors={[colors.accent]}
    />
  );
}
