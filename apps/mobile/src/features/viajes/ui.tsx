import {
  borderWidth,
  colors,
  controlHeight,
  Icon,
  iconSize,
  type IconName,
  radius,
  type ScreenHeaderProps,
  spacing,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { useRouter } from "expo-router";
import { createContext, type ReactNode, useContext } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { AppRefreshControl, AuthScreen } from "../../ui";
import { usePullToRefresh, useRefetchOnFocus } from "../../lib/refresh";
import { useGoBack } from "../../navigation/useGoBack";
import { OfflineBanner } from "../sinconexion";
import { StateScreen } from "../sistema";
import type { Place, Trip } from "./api";
import { ApiFailure, useTrip } from "./useTrips";

/** Recarga del viaje que pinta `WithTrip`: la leen el marco y las pantallas con scroll propio. */
const TripRefreshContext = createContext<{ refreshing: boolean; onRefresh: () => void } | null>(
  null,
);

/** `RefreshControl` del viaje en curso (`undefined` fuera de `WithTrip`). */
export function useTripRefreshControl() {
  const refresh = useContext(TripRefreshContext);
  return refresh === null ? undefined : <AppRefreshControl {...refresh} />;
}

/**
 * Marco de las pantallas de un viaje con el aspecto de los bocetos: fila superior con el círculo
 * de volver y su etiqueta, título, contenido y barra inferior.
 */
const TripBannerContext = createContext<ReactNode>(null);

/**
 * Aviso fijo de las pantallas del viaje que van dentro. Lo pone quien las compone (la ruta), así
 * `viajes` no necesita saber qué dice (la cola de subidas es de `medios`).
 */
export const TripBannerProvider = TripBannerContext.Provider;

/** El aviso fijo que puso la ruta: lo pintan las pantallas del viaje con marco propio (el Plan). */
export function useTripBanner(): ReactNode {
  return useContext(TripBannerContext);
}

export function TripScreen({
  back = true,
  tabs = false,
  children,
  ...frame
}: {
  title?: string;
  /** Texto de la fila superior, junto al círculo de volver; por defecto el título. */
  label?: string;
  subtitle?: string;
  badge?: IconName;
  badgeTone?: "accent" | "danger";
  anchor?: "center" | "top";
  action?: ScreenHeaderProps["action"];
  /** A la derecha del título. */
  titleAccessory?: ReactNode;
  footer?: ReactNode;
  gap?: number;
  titleSize?: "title" | "largeTitle" | "headline";
  /** Sin círculo de volver (pantallas a las que no se vuelve). */
  back?: boolean;
  /** Pantalla de la barra del viaje: deja abajo el hueco de la cápsula flotante. */
  tabs?: boolean;
  children?: ReactNode;
}) {
  // Sin historial (enlace profundo, recarga en web) «volver» lleva a Mis viajes.
  const goBack = useGoBack("/mis-viajes");
  const refreshControl = useTripRefreshControl();
  const clearance = useTabBarClearance();
  const pinned = useContext(TripBannerContext);
  const {
    title,
    label,
    subtitle,
    badge,
    badgeTone,
    anchor,
    action,
    titleAccessory,
    footer,
    gap,
    titleSize,
  } = frame;
  // El pie ya deja `spacing.lg` abajo: se suma lo que falta hasta librar la cápsula.
  const shownFooter =
    tabs && footer !== undefined ? (
      <View style={{ paddingBottom: clearance - spacing.lg }}>{footer}</View>
    ) : (
      footer
    );
  return (
    <AuthScreen
      label={label ?? title ?? ""}
      {...(title === undefined ? {} : { title })}
      {...(back
        ? {
            onBack: goBack,
          }
        : {})}
      {...(subtitle === undefined ? {} : { subtitle })}
      {...(badge === undefined ? {} : { badge })}
      {...(badgeTone === undefined ? {} : { badgeTone })}
      {...(anchor === undefined ? {} : { anchor })}
      {...(action === undefined ? {} : { action })}
      {...(titleAccessory === undefined ? {} : { titleAccessory })}
      {...(shownFooter === undefined ? {} : { footer: shownFooter })}
      {...(gap === undefined ? {} : { gap })}
      {...(titleSize === undefined ? {} : { titleSize })}
      {...(refreshControl === undefined ? {} : { refreshControl })}
      notice={<OfflineBanner />}
      pinned={pinned}
    >
      {children}
      {tabs && footer === undefined ? <View style={{ height: clearance - spacing.xl }} /> : null}
    </AuthScreen>
  );
}

/** Aviso de una consulta fallida: sin red, no existe o fallo del servidor, con «Reintentar». */
export function QueryFailure({
  error,
  onRetry,
  tabs = false,
}: {
  error: unknown;
  onRetry: () => void;
  /** Pantalla de una barra de pestañas: ver `StateScreen`. */
  tabs?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const status = error instanceof ApiFailure ? error.status : 500;
  if (status === 404) {
    return (
      <StateScreen
        kind="error"
        tabs={tabs}
        title={t("viajes.details.notFoundTitle")}
        message={t("viajes.details.notFoundBody")}
        primary={{
          label: t("viajes.archived.toTrips"),
          onPress: () => {
            router.dismissTo("/mis-viajes");
          },
        }}
      />
    );
  }
  return (
    <StateScreen
      kind={status === 0 ? "offline" : "error"}
      tabs={tabs}
      primary={{ label: t("state.retry"), onPress: onRetry }}
    />
  );
}

/** Pinta `children` con el viaje cargado; mientras carga o si falla, un estado a pantalla completa. */
export function WithTrip({
  tripId,
  refreshable = false,
  alsoRefresh = [],
  tabs = false,
  children,
}: {
  tripId: string;
  /** Con «deslizar para recargar» y recarga al volver: solo las pantallas de lectura. */
  refreshable?: boolean;
  /** Recargas de las consultas propias de la pantalla, que se hacen junto a la del viaje. */
  alsoRefresh?: (() => Promise<unknown>)[];
  /** Pestaña de la barra del viaje: el aviso de fallo deja hueco a la cápsula. */
  tabs?: boolean;
  children: (trip: Trip) => ReactNode;
}) {
  const query = useTrip(tripId);
  const { refetch } = query;
  const refresh = usePullToRefresh([refetch, ...alsoRefresh]);
  // Al volver de editar o de otra pantalla el viaje se pide de nuevo.
  // Sin cancelar: si el hijo ya invalidó la consulta y se está pidiendo, no se repite la petición.
  useRefetchOnFocus(() => (refreshable ? refetch({ cancelRefetch: false }) : undefined));
  if (query.data !== undefined) {
    return (
      <TripRefreshContext.Provider value={refreshable ? refresh : null}>
        {children(query.data)}
      </TripRefreshContext.Provider>
    );
  }
  if (query.isError) {
    return (
      <QueryFailure
        error={query.error}
        tabs={tabs}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  return <StateScreen kind="loading" />;
}

/**
 * Acción en píldora con icono («Elegir en el mapa»). `soft` es la blanca con borde fino de la hoja
 * de «Añadir sitio» (40, con la zona táctil ampliada a 44); `outline` la de borde oscuro de
 * «Pegar del portapapeles» (44). `hint` solo lo lee el lector de pantalla.
 */
export function ChipAction({
  label,
  hint,
  icon,
  variant = "soft",
  onPress,
}: {
  label: string;
  hint?: string;
  icon: IconName;
  variant?: "soft" | "outline";
  onPress: () => void;
}) {
  const outline = variant === "outline";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint === undefined ? label : `${label}, ${hint}`}
      onPress={onPress}
      hitSlop={outline ? undefined : { top: 2, bottom: 2 }}
      style={[styles.chip, outline ? styles.chipOutline : styles.chipSoft]}
    >
      <Icon name={icon} size={outline ? iconSize.text : iconSize.action} color={colors.text} />
      <NativeText style={styles.chipLabel}>{label}</NativeText>
    </Pressable>
  );
}

/** Nombre y dirección de un sitio, con el icono de ubicación en su recuadro. */
export function PlaceRow({ place, selected = false }: { place: Place; selected?: boolean }) {
  return (
    <View style={[styles.placeRow, selected && styles.placeRowSelected]}>
      <View style={[styles.placeTile, selected && styles.placeTileSelected]}>
        <Icon name="map-pin" size={iconSize.back} color={selected ? colors.white : colors.accent} />
      </View>
      <View style={styles.rowText}>
        <NativeText numberOfLines={2} style={styles.rowTitle}>
          {place.name}
        </NativeText>
        {place.address !== null ? (
          <NativeText numberOfLines={2} style={styles.rowBody}>
            {place.address}
          </NativeText>
        ) : null}
      </View>
    </View>
  );
}

/** Nombre y dirección de un sitio ya elegido. */
export function PlaceCard({ place }: { place: Place }) {
  return <PlaceRow place={place} />;
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    paddingHorizontal: spacing.lg,
  },
  chipSoft: {
    minHeight: controlHeight.compact,
    borderRadius: radius.chip,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipOutline: {
    alignSelf: "flex-start",
    minHeight: controlHeight.min,
    borderRadius: radius.chip + spacing.xxs,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  chipLabel: { ...typography.label, color: colors.text },
  placeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: borderWidth.mark,
    borderColor: "transparent",
    backgroundColor: colors.white,
  },
  placeRowSelected: { borderColor: colors.accent },
  placeTile: {
    width: spacing.xl + spacing.md,
    height: spacing.xl + spacing.md,
    borderRadius: spacing.sm2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentLight,
  },
  placeTileSelected: { backgroundColor: colors.accent },
  rowText: { flex: 1 },
  rowTitle: { ...typography.rowTitle, color: colors.text },
  rowBody: { ...typography.captionSmall, color: colors.textSecondary },
});
