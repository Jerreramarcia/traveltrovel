import { colors, radius, spacing, typography } from "@app/ui";
import * as Brightness from "expo-brightness";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Image, Platform, StyleSheet, Text as NativeText, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { type Trip, TripScreen } from "../viajes";
import type { Booking, BookingFile } from "./api";
import { useBookingFile } from "./parts";
import { WithBooking } from "./WithBooking";

/** Lado del cuadro blanco y del QR dentro (boceto QRReserva: 240 y 200). */
const BOX = 240;
const QR = 200;

/**
 * «Tu código QR» (boceto QRReserva): un QR se dibuja nítido desde su texto; Aztec y PDF417 se
 * enseñan con la imagen adjunta ampliada (o su texto, si no hay imagen). Sube el brillo al entrar
 * y lo deja como estaba al salir.
 */
export function BookingCodeScreen({ tripId, bookingId }: { tripId: string; bookingId: string }) {
  useFullBrightness();
  return (
    <WithBooking tripId={tripId} bookingId={bookingId}>
      {(trip, booking) => <Code trip={trip} booking={booking} />}
    </WithBooking>
  );
}

/** Brillo al máximo mientras la pantalla está abierta. Si el móvil no deja, no pasa nada. */
function useFullBrightness() {
  useEffect(() => {
    // Lo que se sabe al salir: si ya se salió y el brillo de antes (si se llegó a cambiar).
    const state: { left: boolean; previous: number | null } = { left: false, previous: null };
    void (async () => {
      try {
        const current = await Brightness.getBrightnessAsync();
        if (state.left) return;
        state.previous = current;
        await Brightness.setBrightnessAsync(1);
      } catch {
        // Sin permiso o sin módulo: el código se ve igual.
      }
    })();
    return () => {
      state.left = true;
      const { previous } = state;
      if (previous === null) return;
      // En Android se vuelve al brillo del sistema (automático incluido); en iOS, al de antes.
      const restore =
        Platform.OS === "android"
          ? Brightness.restoreSystemBrightnessAsync()
          : Brightness.setBrightnessAsync(previous);
      void restore.catch(() => undefined);
    };
  }, []);
}

function Code({ trip, booking }: { trip: Trip; booking: Booking }) {
  const { t } = useTranslation();
  const code = booking.code;
  const isQr = code?.format === "qr";
  const image = [...booking.files]
    .sort((a, b) => a.position - b.position)
    .find((file) => file.contentType !== "application/pdf");
  const caption = [booking.locator, booking.title].filter((part) => part !== null).join(" · ");
  return (
    <TripScreen label={t("cartera.code.label")} gap={spacing.lg}>
      <View style={styles.head}>
        <NativeText accessibilityRole="header" style={styles.title}>
          {isQr ? t("cartera.code.titleQr") : t("cartera.code.title")}
        </NativeText>
        <NativeText style={styles.body}>{t("cartera.code.body")}</NativeText>
      </View>
      {code !== null && isQr ? (
        <View style={styles.box}>
          <QRCode
            testID="booking-qr"
            value={code.text}
            size={QR}
            color={colors.text}
            backgroundColor={colors.white}
            ecl="M"
          />
        </View>
      ) : image !== undefined ? (
        <CodeImage trip={trip} booking={booking} file={image} />
      ) : (
        <View style={styles.box}>
          <NativeText selectable style={styles.codeText}>
            {code?.text ?? t("cartera.code.none")}
          </NativeText>
        </View>
      )}
      <NativeText style={styles.caption}>{caption}</NativeText>
    </TripScreen>
  );
}

/** La imagen con el código: la guardada en el móvil o, con red, desde la API. */
function CodeImage({ trip, booking, file }: { trip: Trip; booking: Booking; file: BookingFile }) {
  const { t } = useTranslation();
  const { shown } = useBookingFile(trip.id, booking.id, file);
  if (shown.kind === "unavailable") {
    return (
      <View style={styles.box}>
        <NativeText style={styles.codeText}>{t("cartera.detail.fileUnavailable")}</NativeText>
      </View>
    );
  }
  return (
    <Image
      testID="booking-code-image"
      accessibilityLabel={t("cartera.code.imageLabel", { title: booking.title })}
      accessibilityIgnoresInvertColors
      source={
        shown.kind === "local" ? { uri: shown.uri } : { uri: shown.uri, headers: shown.headers }
      }
      resizeMode="contain"
      style={styles.image}
    />
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs2 },
  title: { ...typography.title, color: colors.text },
  body: { ...typography.secondary, color: colors.textBody },
  box: {
    alignSelf: "center",
    width: BOX,
    minHeight: BOX,
    padding: spacing.lg3,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    backgroundColor: colors.white,
  },
  codeText: { ...typography.bodyStrong, color: colors.text, textAlign: "center" },
  image: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
  },
  caption: { ...typography.label, color: colors.text, textAlign: "center" },
});
