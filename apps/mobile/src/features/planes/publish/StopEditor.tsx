import { Button, colors, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen, Checkbox, TextAction, TextField } from "../../../ui";
import { FilterChip } from "../parts";
import { Confirm } from "./Confirm";
import type { DraftStop } from "./api";

const PRICES = ["gratis", "€", "€€", "€€€"] as const;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Lo que se publica de una parada. La hora se puede poner aquí porque sin ella el plan no se
 * envía. No cambia el viaje: solo el borrador.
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
  const [badTime, setBadTime] = useState(false);
  const [removing, setRemoving] = useState(false);
  const set = (patch: Partial<DraftStop>) => {
    setEdited((current) => ({ ...current, ...patch }));
  };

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
    });
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <AuthScreen
          label={t("planes.publish.stops.editorLabel")}
          title={stop.name}
          onBack={onClose}
          gap={spacing.md}
          footer={<Button label={t("planes.publish.stops.saveStop")} onPress={save} />}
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
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  group: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
