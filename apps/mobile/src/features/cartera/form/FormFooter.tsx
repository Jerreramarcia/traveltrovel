import { Button, colors, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText } from "react-native";
import { FieldError } from "../../../ui";

/**
 * Pie del formulario: el error, «Guardar» y, solo al editar, «Eliminar reserva» en dos pasos (el
 * primero avisa y el segundo confirma).
 */
export function FormFooter({
  error,
  busy,
  editing,
  onSave,
  onDelete,
}: {
  error: string | null;
  busy: boolean;
  /** Se edita una reserva que ya existe: hay «Eliminar». */
  editing: boolean;
  onSave: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      {error !== null ? <FieldError message={error} /> : null}
      <Button label={t("cartera.form.save")} loading={busy} onPress={onSave} />
      {!editing ? null : confirming ? (
        <>
          <NativeText style={styles.hint}>{t("cartera.form.deleteWarning")}</NativeText>
          <Button
            label={t("cartera.form.deleteConfirm")}
            variant="danger"
            disabled={busy}
            onPress={onDelete}
          />
        </>
      ) : (
        <Button
          label={t("cartera.form.delete")}
          variant="text"
          onPress={() => {
            setConfirming(true);
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  hint: { ...typography.caption, color: colors.textSecondary },
});
