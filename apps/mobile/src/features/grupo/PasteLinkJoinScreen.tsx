import { Button, colors, Icon, iconSize, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import * as Clipboard from "../../lib/clipboard";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError, TextAction, TextField } from "../../ui";
import { parseInvitationLink } from "./parseInvitationLink";

/**
 * «Unirme con un enlace» (`/unirme`): se pega el enlace de una invitación, con el texto que traiga
 * alrededor, y se abre la invitación. El texto no se guarda ni se registra.
 */
export function PasteLinkJoinScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/viajes/nuevo");
  const [text, setText] = useState("");
  const [notInvitation, setNotInvitation] = useState(false);

  const change = (value: string) => {
    setText(value);
    setNotInvitation(false);
  };

  // Solo se lee el portapapeles cuando la persona pulsa el botón.
  const paste = async () => {
    change(await Clipboard.getStringAsync());
  };

  const submit = () => {
    const token = parseInvitationLink(text);
    if (token === null) {
      setNotInvitation(true);
      return;
    }
    // `replace`: al unirse, «volver» no regresa a esta pantalla con el enlace ya usado.
    router.replace(`/invitacion/${token}`);
  };

  return (
    <AuthScreen
      label={t("grupo.pasteLink.label")}
      title={t("grupo.pasteLink.title")}
      subtitle={t("grupo.pasteLink.subtitle")}
      onBack={goBack}
      gap={spacing.md2}
      footer={<Button label={t("grupo.pasteLink.submit")} onPress={submit} />}
    >
      <TextField
        icon="link"
        label={t("grupo.pasteLink.field")}
        placeholder={t("grupo.pasteLink.placeholder")}
        value={text}
        onChangeText={change}
        onSubmitEditing={submit}
        returnKeyType="done"
        autoCapitalize="none"
        autoComplete="off"
      />
      <View style={styles.paste}>
        <Icon name="clipboard" size={iconSize.text} color={colors.accent} />
        <TextAction
          label={t("grupo.pasteLink.paste")}
          size="label"
          onPress={() => {
            void paste();
          }}
        />
      </View>
      {notInvitation ? <FieldError message={t("grupo.pasteLink.notInvitation")} /> : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  paste: { flexDirection: "row", alignItems: "center", gap: spacing.xs2 },
});
