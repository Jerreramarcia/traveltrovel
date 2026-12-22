import { Button, colors, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError, TextField } from "../../ui";
import { WithTrip, type Trip } from "../viajes";
import type { InvitableRole } from "./api";
import { RoleChips } from "./parts";
import { shareInvitation } from "./share";
import { useCreatePersonalInvitation } from "./useGroup";
import { validatePersonName } from "./validation";

/**
 * «Invitar a una persona»: con su nombre y el rol se crea un enlace de un solo uso y se abre el
 * menú de compartir. La invitación queda «Pendiente de aceptar» en la lista.
 */
export function InvitePersonScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <InvitePerson trip={trip} />}</WithTrip>;
}

function InvitePerson({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/viajes/${trip.id}/viajeros`);
  const create = useCreatePersonalInvitation(trip.id);
  const [name, setName] = useState("");
  const [role, setRole] = useState<InvitableRole>("traveler");
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState(false);
  const [sending, setSending] = useState(false);

  const submit = async () => {
    const invalid = validatePersonName(name);
    setNameError(invalid === null ? undefined : t(invalid));
    setFormError(false);
    if (invalid !== null) return;
    setSending(true);
    const result = await create({ inviteeName: name.trim(), role });
    setSending(false);
    if (!result.ok) {
      setFormError(true);
      return;
    }
    await shareInvitation(result.data.url);
    goBack();
  };

  return (
    <AuthScreen
      label={t("grupo.invitePerson.label", { trip: trip.name })}
      onBack={goBack}
      title={t("grupo.invitePerson.title")}
      titleSize="largeTitle"
      subtitle={t("grupo.invitePerson.subtitle")}
      subtitleTone="muted"
      footer={
        <Button
          variant="accent"
          label={t("grupo.invitePerson.submit")}
          loading={sending}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <TextField
        label={t("grupo.invitePerson.name")}
        value={name}
        onChangeText={setName}
        placeholder={t("grupo.invitePerson.namePlaceholder")}
        autoComplete="name"
        textContentType="name"
        error={nameError}
      />
      <View style={styles.block}>
        <NativeText style={styles.label}>{t("grupo.roleTitle")}</NativeText>
        <RoleChips t={t} selected={role} onSelect={setRole} />
        <NativeText style={styles.help}>{t(`grupo.roleHelp.${role}`)}</NativeText>
      </View>
      {formError ? <FieldError message={t("grupo.invitePerson.error")} /> : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
  help: { ...typography.captionSmall, color: colors.textSecondary },
});
