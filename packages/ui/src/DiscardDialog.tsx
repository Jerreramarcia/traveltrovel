import { Modal, StyleSheet, Text as NativeText, View } from "react-native";
import { Button } from "./Button";
import { colors, radius, spacing, typography } from "./tokens";

export type DiscardDialogProps = {
  visible: boolean;
  title: string;
  onKeep: () => void;
  onDiscard: () => void;
  // @app/ui no traduce: la app pasa sus textos; sin ellos, los del boceto.
  keepLabel?: string;
  discardLabel?: string;
};

// Confirmación antes de perder cambios (boceto Descartar).
export function DiscardDialog({
  visible,
  title,
  onKeep,
  onDiscard,
  keepLabel = "Seguir editando",
  discardLabel = "Descartar",
}: DiscardDialogProps) {
  return (
    // El «atrás» de Android con el diálogo abierto es «Seguir editando».
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onKeep}>
      <View style={styles.overlay}>
        <View accessibilityRole="alert" accessibilityViewIsModal style={styles.card}>
          <NativeText accessibilityRole="header" style={styles.title}>
            {title}
          </NativeText>
          <Button label={keepLabel} variant="secondary" onPress={onKeep} />
          <Button label={discardLabel} variant="danger" onPress={onDiscard} />
        </View>
      </View>
    </Modal>
  );
}

export const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.overlay,
  },
  card: {
    gap: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg4,
    paddingBottom: spacing.md,
  },
  title: { ...typography.headline, color: colors.text, marginBottom: spacing.sm2 },
});
