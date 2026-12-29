import { colors, Icon, iconSize } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet } from "react-native";
import { useTrip } from "../viajes";
import { canUploadPhotos } from "./roles";

const SIZE = 52;

/**
 * La cámara redonda de la cabecera del viaje (boceto HojaAnadir): abre la hoja «Añadir». No sale
 * para quien solo puede mirar.
 */
export function AddButton({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const trip = useTrip(tripId).data;
  if (trip === undefined || !canUploadPhotos(trip)) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("medios.addSheet.button")}
      onPress={() => {
        router.push(`/viajes/${tripId}/anadir`);
      }}
      style={styles.button}
    >
      <Icon name="camera" size={iconSize.back} color={colors.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.cta,
  },
});
