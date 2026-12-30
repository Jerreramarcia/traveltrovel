import { Button, colors, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, StyleSheet, Text as NativeText, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useConfirmDiscard } from "../../../navigation/useConfirmDiscard";
import { AuthScreen, Checkbox, TextAction, TextField } from "../../../ui";
import { FilterChip } from "../parts";
import { Confirm } from "./Confirm";
import type { DraftStop } from "./api";

const PRICES = ["gratis", "€", "€€", "€€€"] as const;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_NOTE = 200;

/**
 * Lo que se publica de una parada. La hora se puede poner aquí porque sin ella el plan no se
 * envía. No cambia el viaje: solo el borrador. Cerrar con cambios pregunta antes de descartarlos.
 */
export function StopEditor({
  stop,
  onSave,
  onRemove,
  onClose,
}: {
  stop: DraftStop;
  onSave: (stop: DraftStop) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [edited, setEdited] = useState(stop);
  const [time, setTime] = useState(stop.time ?? "");
  const [tip, setTip] = useState(stop.tip ?? "");
  const [note, setNote] = useState(stop.travelToNext?.note ?? "");
  const [badTime, setBadTime] = useState(false);
  const [removing, setRemoving] = useState(false);
  const set = (patch: Partial<DraftStop>) => {
    setEdited((current) => ({ ...current, ...patch }));
  };

  const dirty =
    JSON.stringify(edited) !== JSON.stringify(stop) ||
    time !== (stop.time ?? "") ||
    tip !== (stop.tip ?? "") ||
    note !== (stop.travelToNext?.note ?? "");
  const { dialog, guard } = useConfirmDiscard(dirty, "stop");
  const close = () => {
    guard(onClose);
  };
  const longNote = note.trim().length > MAX_NOTE;

  const save = () => {
    const value = time.trim();
    if (value !== "" && !TIME.test(value)) {
      setBadTime(true);
      return;
    }
    onSave({
      ...edited,
      time: value === "" ? null : value,
      tip: tip.trim() === "" ? null : tip,
      travelToNext: edited.travelToNext && {
        ...edited.travelToNext,
        note: note.trim() === "" ? null : note.trim(),
      },
    });
  };

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      {/* El `Modal` queda fuera del margen seguro de la app: lleva el suyo. */}
      <SafeAreaView testID="stop-editor" style={styles.screen} edges={["top", "bottom"]}>
        <AuthScreen
          label={t("planes.publish.stops.editorLabel")}
          title={stop.name}
          onBack={close}
          gap={spacing.md}
          footer={
            <Button
              label={t("planes.publish.stops.saveStop")}
              disabled={longNote}
              {...(longNote ? { disabledReason: t("planes.publish.stops.shortenNote") } : {})}
              onPress={save}
            />
          }
        >
          <TextField
            label={t("planes.publish.stops.time")}
            value={time}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            onChangeText={(value) => {
              setTime(value);
              setBadTime(false);
            }}
            error={badTime ? t("planes.publish.stops.badTime") : undefined}
          />
          <TextField
            label={t("planes.publish.stops.kind")}
            value={edited.kind}
            maxLength={40}
            onChangeText={(kind) => {
              set({ kind });
            }}
          />
          <TextField
            label={t("planes.publish.stops.neighborhood")}
            value={edited.neighborhood}
            maxLength={80}
            onChangeText={(neighborhood) => {
              set({ neighborhood });
            }}
          />
          <View style={styles.group}>
            <NativeText style={styles.label}>{t("planes.publish.stops.priceLevel")}</NativeText>
            <View accessibilityRole="radiogroup" style={styles.chips}>
              {PRICES.map((price) => (
                <FilterChip
                  key={price}
                  radio
                  label={t(`planes.plan.prices.${price}`)}
                  selected={edited.priceLevel === price}
                  onPress={() => {
                    set({ priceLevel: price });
                  }}
                />
              ))}
            </View>
          </View>
          <TextField
            label={t("planes.publish.stops.whatToDo")}
            value={edited.whatToDo}
            maxLength={800}
            multiline
            onChangeText={(whatToDo) => {
              set({ whatToDo });
            }}
          />
          <TextField
            label={t("planes.publish.stops.tip")}
            value={tip}
            maxLength={400}
            multiline
            onChangeText={setTip}
          />
          {edited.travelToNext === null ? null : (
            <TextField
              label={t("planes.publish.stops.travelNote")}
              value={note}
              multiline
              placeholder={t("planes.publish.stops.travelNoteExample")}
              hint={t("planes.publish.stops.travelBy", {
                minutes: edited.travelToNext.minutes,
                mode: t(`planes.stop.travelModes.${edited.travelToNext.mode}`),
              })}
              onChangeText={setNote}
              error={longNote ? t("planes.publish.stops.travelNoteTooLong") : undefined}
            />
          )}
          <Checkbox
            card
            label={t("planes.plan.gem")}
            checked={edited.isHiddenGem}
            onChange={(isHiddenGem) => {
              set({ isHiddenGem });
            }}
          />
          {removing ? (
            <Confirm
              title={t("planes.publish.stops.removeTitle")}
              body={t("planes.publish.stops.removeBody")}
              confirm={t("planes.publish.stops.removeConfirm")}
              onConfirm={onRemove}
              onCancel={() => {
                setRemoving(false);
              }}
            />
          ) : (
            <TextAction
              block
              label={t("planes.publish.stops.remove")}
              onPress={() => {
                setRemoving(true);
              }}
            />
          )}
        </AuthScreen>
        {dialog}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  group: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
