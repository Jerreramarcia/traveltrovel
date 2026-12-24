import {
  colors,
  coverGradientFor,
  coverGradientPoints,
  Icon,
  iconSize,
  spacing,
  typography,
} from "@app/ui";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import type { ImageSource } from "./MediaTile";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text as NativeText,
  View,
  type ViewStyle,
} from "react-native";

// Botón de reproducir del boceto VideoPlan: un círculo blanco de 72.
const PLAY_SIZE = 72;
const PLAY_BACKGROUND = "rgba(255,255,255,.92)";

export type VideoPlayerProps = {
  /** Dirección del vídeo (la API lo sirve por rangos). */
  uri: string;
  /** Cabeceras de la petición (sesión) si el vídeo no es público. */
  headers?: Record<string, string>;
  /** Portada: lo que se ve hasta que se pulsa reproducir. `null`: solo el degradado. */
  poster: ImageSource | null;
  /** Para elegir el degradado de detrás de la portada (el mismo para el mismo medio). */
  id?: string;
  fit?: "cover" | "contain";
  /** `false`: el vídeo ya no es el que se ve (otro del visor); se pausa. */
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Vídeo con su portada (boceto VideoPlan): se ve la portada con el botón de reproducir y el vídeo
 * no se pide hasta pulsarlo. Después se reproduce con los controles del sistema. Lo usan la ficha
 * del plan y, más adelante, el diario del viaje.
 */
export function VideoPlayer({
  uri,
  headers,
  poster,
  id = uri,
  fit = "cover",
  active = true,
  style,
  testID,
}: VideoPlayerProps) {
  const { t } = useTranslation();
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => {
    setFailed(true);
  }, []);
  return (
    <LinearGradient
      colors={coverGradientFor(id)}
      start={coverGradientPoints.start}
      end={coverGradientPoints.end}
      style={[styles.box, style]}
    >
      {poster === null ? null : (
        <Image
          testID={testID === undefined ? undefined : `${testID}-poster`}
          accessibilityIgnoresInvertColors
          source={poster}
          contentFit={fit}
          style={StyleSheet.absoluteFill}
        />
      )}
      {started && !failed ? (
        <Playing
          uri={uri}
          headers={headers}
          fit={fit}
          testID={testID}
          active={active}
          onFail={onFail}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("medios.video.play")}
          testID={testID === undefined ? undefined : `${testID}-play`}
          onPress={() => {
            setFailed(false);
            setStarted(true);
          }}
          style={styles.cover}
        >
          <View style={styles.play}>
            <Icon name="play" size={iconSize.state} color={colors.text} fill={colors.text} />
          </View>
          {failed ? (
            <NativeText accessibilityRole="alert" style={styles.error}>
              {t("medios.video.error")}
            </NativeText>
          ) : null}
        </Pressable>
      )}
    </LinearGradient>
  );
}

function Playing({
  uri,
  headers,
  fit,
  testID,
  active,
  onFail,
}: {
  uri: string;
  headers: Record<string, string> | undefined;
  fit: "cover" | "contain";
  testID: string | undefined;
  active: boolean;
  onFail: () => void;
}) {
  const player = useVideoPlayer(headers === undefined ? { uri } : { uri, headers }, (created) => {
    created.play();
  });
  // Pausa al dejar de ser el medio que se ve y al salir de la pantalla (abrir otra encima o volver).
  useEffect(() => {
    if (!active) player.pause();
  }, [active, player]);
  useFocusEffect(
    useCallback(
      () => () => {
        player.pause();
      },
      [player],
    ),
  );
  useEffect(() => {
    const subscription = player.addListener("statusChange", ({ status }) => {
      if (status === "error") onFail();
    });
    return () => {
      subscription.remove();
    };
  }, [player, onFail]);
  return (
    <VideoView
      testID={testID}
      player={player}
      nativeControls
      contentFit={fit === "cover" ? "cover" : "contain"}
      style={StyleSheet.absoluteFill}
    />
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden" },
  cover: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  play: {
    width: PLAY_SIZE,
    height: PLAY_SIZE,
    borderRadius: PLAY_SIZE / 2,
    backgroundColor: PLAY_BACKGROUND,
    alignItems: "center",
    justifyContent: "center",
    // El triángulo parece centrado si se corre un poco a la derecha.
    paddingLeft: spacing.xs,
  },
  error: { ...typography.caption, color: colors.white, marginTop: spacing.md },
});
