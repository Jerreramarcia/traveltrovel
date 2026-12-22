import {
  borderWidth,
  Button,
  colors,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError, TextField } from "../../ui";
import { WithTrip, type Trip } from "../viajes";
import { useAddGuest } from "./useGroup";
import { validatePersonName } from "./validation";

/**
 * «Añadir a alguien sin cuenta» (boceto 145): nombre y, opcional, un correo o teléfono que solo
 * se guarda. La persona sale en la lista como «Sin cuenta». Su resumen por enlace y unirla a una
 * cuenta nueva son de otra fase, así que no se anuncian.
 */
export function AddGuestScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <AddGuest trip={trip} />}</WithTrip>;
}

// Lo que sí vale hoy de una persona sin cuenta (los gastos y su resumen llegan en la fase 4).
const INFO = [
  { icon: "users", title: "grupo.addGuest.infoGroupTitle", body: "grupo.addGuest.infoGroupBody" },
  { icon: "user", title: "grupo.addGuest.infoNoAppTitle", body: "grupo.addGuest.infoNoAppBody" },
  {
    icon: "trash",
    title: "grupo.addGuest.infoRemoveTitle",
    body: "grupo.addGuest.infoRemoveBody",
  },
] as const satisfies readonly { icon: IconName; title: string; body: string }[];

function AddGuest({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/viajes/${trip.id}/viajeros`);
  const add = useAddGuest(trip.id);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState(false);
  const [sending, setSending] = useState(false);
  const trimmedName = name.trim();

  const submit = async () => {
    const invalid = validatePersonName(name);
    setNameError(invalid === null ? undefined : t(invalid));
    setFormError(false);
    if (invalid !== null) return;
    setSending(true);
    const trimmedContact = contact.trim();
    const result = await add({
      name: trimmedName,
      ...(trimmedContact === "" ? {} : { contact: trimmedContact }),
    });
    setSending(false);
    if (!result.ok) {
      setFormError(true);
      return;
    }
    goBack();
  };

  return (
    <AuthScreen
      label={t("grupo.addGuest.label", { trip: trip.name })}
      onBack={goBack}
      title={t("grupo.addGuest.title")}
      titleSize="largeTitle"
      subtitle={t("grupo.addGuest.subtitle")}
      subtitleTone="muted"
      footer={
        <Button
          variant="accent"
          label={
            trimmedName === "" || validatePersonName(name) !== null
              ? t("grupo.addGuest.submit")
              : t("grupo.addGuest.submitNamed", { name: trimmedName })
          }
          loading={sending}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <TextField
        label={t("grupo.addGuest.name")}
        value={name}
        onChangeText={setName}
        autoComplete="name"
        textContentType="name"
        error={nameError}
      />
      <TextField
        label={t("grupo.addGuest.contact")}
        value={contact}
        onChangeText={setContact}
        placeholder={t("grupo.addGuest.contactPlaceholder")}
        hint={t("grupo.addGuest.contactHint")}
        autoCapitalize="none"
        autoComplete="off"
      />
      <View style={styles.info}>
        {INFO.map((item, index) => (
          <View key={item.title} style={[styles.infoRow, index > 0 && styles.infoRowDivided]}>
            <Icon name={item.icon} size={iconSize.back} color={colors.accent} />
            <View style={styles.infoTexts}>
              <NativeText style={styles.infoTitle}>{t(item.title)}</NativeText>
              <NativeText style={styles.infoBody}>{t(item.body)}</NativeText>
            </View>
          </View>
        ))}
      </View>
      {formError ? <FieldError message={t("grupo.addGuest.error")} /> : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  info: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  infoRowDivided: { borderTopWidth: borderWidth.thin, borderTopColor: colors.background },
  infoTexts: { flex: 1, minWidth: 0 },
  infoTitle: { ...typography.label, color: colors.text },
  infoBody: { ...typography.secondary, color: colors.textSecondary },
});
