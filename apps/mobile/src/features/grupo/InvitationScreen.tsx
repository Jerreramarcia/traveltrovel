import { daysBetween } from "@app/shared";
import {
  Button,
  colors,
  controlHeight,
  coverGradientPoints,
  coverGradients,
  coverScrim,
  Icon,
  iconSize,
  type IconName,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError, TextAction } from "../../ui";
import { setPostLoginTarget, useAccessGatesPassed, useSession } from "../identidad";
import { StateScreen } from "../sistema";
import { formatDateRange } from "../viajes";
import type { InvitationPreview } from "./api";
import { parseInvitationLink } from "./parseInvitationLink";
import { setPendingJoin, takePendingJoin } from "./pendingJoin";
import {
  GroupFailure,
  useAcceptInvitation,
  useDeclineInvitation,
  useInvitationPreview,
} from "./useGroup";

// Portada del boceto 72: 200 de alto con la capa oscura en los 110 de abajo.
const HERO_HEIGHT = 200;
const HERO_SCRIM_TOP = "45%";
// Radio de la portada en el boceto.
const HERO_RADIUS = 20;
// Opacidad de las fechas sobre la portada.
const HERO_DATES_OPACITY = 0.95;

type Ended = "expired" | "invalid";
type Failure = "join" | "decline";

/** Qué pasó con una respuesta fallida: caducada (410), no válida (404/400) u otro fallo. */
function endedBy(status: number): Ended | null {
  if (status === 410) return "expired";
  if (status === 404 || status === 400) return "invalid";
  return null;
}

/**
 * Invitación recibida (ruta pública `invitacion/[token]`).
 * - Con sesión, boceto 72: «Unirme al viaje» y «Rechazar invitación».
 * - Sin sesión: «Crear cuenta y unirme» y «Entrar y unirme». Antes de ir al acceso guarda el
 *   destino (volver aquí) y la unión pendiente de este token: al volver con sesión se une sola,
 *   una única vez.
 * - 410: boceto 87. 404: enlace no válido.
 */
export function InvitationScreen({ token }: { token: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { status } = useSession();
  // La unión pendiente espera a que se pasen las puertas de la raíz (primeros pasos, términos).
  const gatesPassed = useAccessGatesPassed();
  // Algo que no es un token no se manda a la API (respondería 400).
  const valid = parseInvitationLink(token) === token;
  const preview = useInvitationPreview(token, { enabled: valid });
  const accept = useAcceptInvitation();
  const declineCall = useDeclineInvitation();
  const [ended, setEnded] = useState<Ended | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const join = useCallback(async () => {
    setBusy(true);
    setFailure(null);
    const result = await accept(token);
    if (result.ok) {
      // `replace`: «volver» desde «unido» no regresa a la invitación ni al acceso.
      router.replace(`/viajes/${result.data.tripId}/unido`);
      return;
    }
    setBusy(false);
    const outcome = endedBy(result.status);
    if (outcome === null) setFailure("join");
    else setEnded(outcome);
  }, [accept, router, token]);

  useFocusEffect(
    useCallback(() => {
      if (status === "signedOut") {
        // Se volvió del acceso sin entrar: se olvida la unión pendiente y el destino.
        setPendingJoin(null);
        setPostLoginTarget(null);
      } else if (status === "signedIn" && gatesPassed && valid && takePendingJoin(token)) {
        void join();
      }
    }, [status, gatesPassed, valid, token, join]),
  );

  const decline = async () => {
    setBusy(true);
    setFailure(null);
    const result = await declineCall(token);
    if (result.ok) {
      // Sin volver a pintar: la vista previa ya se olvidó y no se debe pedir otra vez.
      router.dismissTo("/mis-viajes");
      return;
    }
    setBusy(false);
    const outcome = endedBy(result.status);
    if (outcome === null) setFailure("decline");
    else setEnded(outcome);
  };

  const goToAccess = (pathname: "/entrar" | "/crear-cuenta") => {
    setPostLoginTarget(`/invitacion/${token}`);
    setPendingJoin(token);
    // El registro recibe el token para pintar el aviso «Te unirás a …».
    router.push(
      pathname === "/crear-cuenta" ? { pathname, params: { invitacion: token } } : pathname,
    );
  };

  const previewEnded = preview.error instanceof GroupFailure ? endedBy(preview.error.status) : null;
  const shown = valid ? (ended ?? previewEnded) : "invalid";

  if (shown === "expired") return <ExpiredInvitation signedIn={status === "signedIn"} />;
  if (shown === "invalid") {
    return (
      <StateScreen
        kind="error"
        title={t("grupo.invitation.invalidTitle")}
        message={t("grupo.invitation.invalidBody")}
        primary={{
          label: t("grupo.invitation.home"),
          onPress: () => {
            router.dismissTo("/descubrir");
          },
        }}
      />
    );
  }
  if (preview.isError) {
    const offline = preview.error instanceof GroupFailure && preview.error.status === 0;
    return (
      <StateScreen
        kind={offline ? "offline" : "error"}
        primary={{
          label: t("state.retry"),
          onPress: () => {
            void preview.refetch();
          },
        }}
      />
    );
  }
  if (preview.data === undefined || status === "loading") return <StateScreen kind="loading" />;

  const signedIn = status === "signedIn";
  return (
    <InvitationFrame
      preview={preview.data}
      footer={
        signedIn ? (
          <Button
            label={t("grupo.invitation.join")}
            disabled={busy}
            onPress={() => {
              void join();
            }}
          />
        ) : (
          <>
            <Button
              label={t("grupo.invitation.register")}
              onPress={() => {
                goToAccess("/crear-cuenta");
              }}
            />
            <Button
              label={t("grupo.invitation.signIn")}
              variant="secondary"
              onPress={() => {
                goToAccess("/entrar");
              }}
            />
          </>
        )
      }
    >
      {failure !== null ? <FieldError message={t(`grupo.invitation.${failure}Error`)} /> : null}
      {signedIn ? (
        <View style={styles.decline}>
          <TextAction
            label={t("grupo.invitation.decline")}
            size="label"
            tone="muted"
            disabled={busy}
            onPress={() => {
              void decline();
            }}
          />
        </View>
      ) : null}
    </InvitationFrame>
  );
}

/** Marco del boceto 72: portada con el viaje, quién invita, cuántos van y qué podrás hacer. */
function InvitationFrame({
  preview,
  footer,
  children,
}: {
  preview: InvitationPreview;
  footer: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const goBack = useGoBack("/descubrir");
  const { trip } = preview;
  const nights = daysBetween(trip.startDate, trip.endDate);
  const features: { icon: IconName; text: string }[] = [
    { icon: "list", text: t("grupo.invitation.itinerary") },
    preview.role === "viewer"
      ? { icon: "lock", text: t("grupo.invitation.roleViewer") }
      : { icon: "pencil", text: t("grupo.invitation.roleTraveler") },
  ];
  return (
    <AuthScreen label={t("grupo.invitation.label")} onBack={goBack} gap={0} footer={footer}>
      <View style={styles.hero}>
        <LinearGradient
          colors={coverGradients[0] as [string, string]}
          {...coverGradientPoints}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={coverScrim}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.heroScrim}
        />
        <View style={styles.heroTexts}>
          <NativeText style={styles.heroName}>{trip.name}</NativeText>
          <NativeText style={styles.heroDates}>
            {t("grupo.invitation.dates", {
              dates: formatDateRange(trip.startDate, trip.endDate),
              nights: t("viajes.details.nights", { count: nights }),
            })}
          </NativeText>
        </View>
      </View>
      <NativeText accessibilityRole="header" style={styles.title}>
        {t("grupo.invitation.title", { name: preview.inviterFirstName })}
      </NativeText>
      <NativeText style={styles.body}>
        {t("grupo.invitation.members", { count: preview.memberCount })}
      </NativeText>
      <View style={styles.card}>
        {features.map((feature) => (
          <View key={feature.icon} style={styles.feature}>
            <Icon name={feature.icon} size={iconSize.row} color={colors.accent} />
            <NativeText style={styles.featureText}>{feature.text}</NativeText>
          </View>
        ))}
      </View>
      {children}
    </AuthScreen>
  );
}

/** Boceto 87. Sin sesión, también «Ya tengo cuenta». */
function ExpiredInvitation({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  return (
    <AuthScreen
      label={t("grupo.invitation.label")}
      onBack={goBack}
      badge="clock"
      badgeTone="warning"
      title={t("grupo.invitation.expiredTitle")}
      subtitle={t("grupo.invitation.expiredBody")}
      footer={
        <>
          <Button
            label={t("grupo.invitation.home")}
            onPress={() => {
              router.dismissTo("/descubrir");
            }}
          />
          {signedIn ? null : (
            <Button
              label={t("grupo.invitation.haveAccount")}
              variant="secondary"
              onPress={() => {
                router.push("/entrar");
              }}
            />
          )}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  hero: {
    minHeight: HERO_HEIGHT,
    borderRadius: HERO_RADIUS,
    overflow: "hidden",
    justifyContent: "flex-end",
    backgroundColor: colors.text,
    marginBottom: spacing.md2,
  },
  heroScrim: { position: "absolute", left: 0, right: 0, bottom: 0, top: HERO_SCRIM_TOP },
  heroTexts: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md2,
    paddingTop: spacing.xl,
  },
  heroName: { ...typography.title, color: colors.white },
  heroDates: { ...typography.bodySmall, color: colors.white, opacity: HERO_DATES_OPACITY },
  title: { ...typography.heading, color: colors.text, marginBottom: spacing.xs2 },
  body: { ...typography.secondary, color: colors.textBody, marginBottom: spacing.md },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md2,
    gap: spacing.md,
  },
  feature: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  featureText: { ...typography.bodySmall, color: colors.text, flex: 1 },
  decline: {
    alignItems: "flex-start",
    justifyContent: "center",
    minHeight: controlHeight.min,
    marginTop: spacing.sm2,
  },
});
