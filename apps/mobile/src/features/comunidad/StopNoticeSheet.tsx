import { Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
} from "react-native";
import { useToast } from "../../lib/toast";
import { FieldError, RadioRow, TextField } from "../../ui";
import { ApiFailure } from "../viajes";
import type { StopNoticeKind } from "./api";
import { useReviews, useStopNotice } from "./hooks";
import { STOP_NOTICE_KINDS } from "./reportOptions";

/** El tope de la API para el texto. */
const TEXT_MAX = 500;
// La raya de arrastre de las hojas (como «Añadir fotos» de Valorar).
const HANDLE_WIDTH = 36;
const HANDLE_HEIGHT = 4;

/**
 * «Avisar de un cambio» en la tarjeta de una parada (spec §2.4.7): solo a quien la ficha deja
 * reseñar (`permission.trip`), también si ya reseñó, porque es quien viajó con el plan. Abre la hoja
 * con «Ha cerrado», «Ha cambiado el horario», «Ha cambiado el precio» y «Otro», y un texto
 * opcional. El aviso llega al creador sin decir quién lo manda.
 */
export function StopNoticeAction({
  planId,
  stopId,
  stopName,
}: {
  planId: string;
  stopId: string;
  stopName: string;
}) {
  const { t } = useTranslation();
  const { permission } = useReviews(planId);
  const [open, setOpen] = useState(false);
  const traveled =
    permission !== undefined && (permission.trip !== null || permission.reason === "already");
  if (!traveled) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("comunidad.stopNotice.open")}. ${t("comunidad.stopNotice.openHint")}`}
        onPress={() => {
          setOpen(true);
        }}
        style={styles.open}
      >
        <Icon name="alert-triangle" size={iconSize.row} color={colors.accent} />
        <View style={styles.openTexts}>
          <NativeText style={styles.openTitle}>{t("comunidad.stopNotice.open")}</NativeText>
          <NativeText style={styles.openHint}>{t("comunidad.stopNotice.openHint")}</NativeText>
        </View>
      </Pressable>
      {open ? (
        <StopNoticeSheet
          planId={planId}
          stopId={stopId}
          stopName={stopName}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function errorKey(failure: unknown) {
  if (failure instanceof ApiFailure) {
    if (failure.status === 403) return "comunidad.stopNotice.errors.forbidden" as const;
    if (failure.status === 404) return "comunidad.stopNotice.errors.gone" as const;
    if (failure.code === "RATE_LIMITED") return "comunidad.stopNotice.errors.rateLimited" as const;
    if (failure.status === 0) return "sinconexion.needsNetwork" as const;
  }
  return "comunidad.stopNotice.errors.generic" as const;
}

function StopNoticeSheet({
  planId,
  stopId,
  stopName,
  onClose,
}: {
  planId: string;
  stopId: string;
  stopName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const notice = useStopNotice();
  const [kind, setKind] = useState<StopNoticeKind | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (kind === null || notice.isPending) return;
    setError(null);
    const trimmed = text.trim();
    try {
      await notice.mutateAsync({ planId, stopId, kind, text: trimmed === "" ? null : trimmed });
      toast.show({ message: t("comunidad.stopNotice.sent") });
      onClose();
    } catch (failure) {
      setError(t(errorKey(failure)));
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.overlay}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("comunidad.stopNotice.cancel")}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View accessibilityViewIsModal style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.handle} />
            <NativeText accessibilityRole="header" style={styles.title}>
              {t("comunidad.stopNotice.title")}
            </NativeText>
            <NativeText style={styles.subtitle}>
              {t("comunidad.stopNotice.subtitle", { stop: stopName })}
            </NativeText>
            {STOP_NOTICE_KINDS.map((one) => (
              <RadioRow
                key={one}
                label={t(`comunidad.stopNotice.kinds.${one}`)}
                checked={kind === one}
                onPress={() => {
                  setKind(one);
                }}
              />
            ))}
            <TextField
              label={t("comunidad.stopNotice.more")}
              placeholder={t("comunidad.stopNotice.placeholder")}
              value={text}
              onChangeText={setText}
              multiline
              maxLength={TEXT_MAX}
            />
            {error === null ? null : <FieldError message={error} />}
            <Button
              label={t("comunidad.stopNotice.send")}
              disabled={kind === null}
              loading={notice.isPending}
              disabledReason={kind === null ? t("comunidad.stopNotice.needKind") : undefined}
              onPress={() => {
                void send();
              }}
            />
            <Button
              variant="secondary"
              label={t("comunidad.stopNotice.cancel")}
              onPress={onClose}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  open: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 56,
    padding: spacing.md2,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  openTexts: { flex: 1 },
  openTitle: { ...typography.label, color: colors.text },
  openHint: { ...typography.captionSmall, color: colors.textSecondary },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  // Fondo gris, como Denunciar: las opciones son filas blancas.
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
  },
  content: { padding: spacing.lg3, gap: spacing.sm },
  handle: {
    alignSelf: "center",
    width: HANDLE_WIDTH,
    height: HANDLE_HEIGHT,
    borderRadius: HANDLE_HEIGHT / 2,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  title: { ...typography.headline, color: colors.text },
  subtitle: { ...typography.secondary, color: colors.textBody, marginBottom: spacing.xs },
});
