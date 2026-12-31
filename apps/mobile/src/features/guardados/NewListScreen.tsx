import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  radius,
  spacing,
  TextField,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
  type ViewStyle,
} from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { RadioRow } from "../../ui";
import { useProfile, useSaveProfile } from "../perfil";
import { StateScreen } from "../sistema";
import { useTrips } from "../viajes";
import type { ListVisibility, SavedList } from "./api";
import { useCreateList, useList, useUpdateList } from "./hooks";

const NAME_MAX = 60;

/**
 * «Nueva lista» (boceto NuevaLista) y, con `listId`, «Editar lista»: nombre y quién la ve, «Solo
 * yo», «Con mi grupo de viaje» (se elige el viaje; su grupo puede añadir y quitar planes y lugares)
 * o «Pública en mi perfil». Una lista de grupo no pasa a pública (la API lo rechaza), así que al
 * editarla no se ofrece. La portada a elegir del boceto no se pinta: sale del primer plan con foto.
 */
export function NewListScreen({ listId }: { listId?: string } = {}) {
  if (listId === undefined) return <ListForm initial={null} />;
  return <EditList listId={listId} />;
}

function EditList({ listId }: { listId: string }) {
  const { t } = useTranslation();
  const goBack = useGoBack("/guardados?pestana=listas");
  const query = useList(listId);
  if (query.data !== undefined) return <ListForm initial={query.data} />;
  if (query.isError) {
    return (
      <StateScreen
        kind="error"
        message={t("guardados.newListScreen.loadError")}
        primary={{
          label: t("state.retry"),
          onPress: () => {
            void query.refetch();
          },
        }}
        secondary={{ label: t("guardados.newListScreen.back"), onPress: goBack }}
      />
    );
  }
  return <StateScreen kind="loading" />;
}

function ListForm({ initial }: { initial: SavedList | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/guardados?pestana=listas");
  const create = useCreateList();
  const update = useUpdateList(initial?.id ?? "");
  const save = initial === null ? create : update;
  const profile = useProfile();
  const saveProfile = useSaveProfile();
  const trips = useTrips();
  const [name, setName] = useState(initial?.name ?? "");
  const [visibility, setVisibility] = useState<ListVisibility>(initial?.visibility ?? "private");
  const [tripId, setTripId] = useState<string | null>(initial?.tripId ?? null);
  const [failed, setFailed] = useState<"error" | "trip" | "profile" | "moderated" | null>(null);
  const [asking, setAsking] = useState(false);
  const [turningOn, setTurningOn] = useState(false);
  const clean = name.trim();
  const ready = clean !== "" && (visibility !== "trip" || tripId !== null);
  const openTrips = (trips.data ?? []).filter((trip) => !trip.archived);
  // Una lista de grupo sigue siéndolo o pasa a «Solo yo»: a pública, no. Tampoco una que la
  // moderación retiró (la API da 409): así nunca se pide encender el perfil para nada.
  const moderated = initial?.moderated === true;
  const canBePublic = initial?.visibility !== "trip" && !moderated;
  // Solo se pregunta si se sabe que el perfil es privado. Sin saberlo (cargando o con error) se
  // intenta guardar y, si la API dice `PROFILE_NOT_PUBLIC`, se pregunta entonces.
  const privateProfile = profile.data?.preferences.privacy.publicProfile === false;

  const send = () => {
    save.mutate(
      { name: clean, visibility, tripId: visibility === "trip" ? tripId : null },
      {
        onSuccess: () => {
          if (initial === null) router.dismissTo("/guardados?pestana=listas");
          else goBack();
        },
        onError: (error) => {
          // El perfil está apagado (o se apagó en otro sitio entre medias): se pregunta.
          if (error.status === 409 && error.code === "PROFILE_NOT_PUBLIC") setAsking(true);
          // Otro 409: la moderación retiró la lista y no puede ser pública; reintentar no sirve.
          else if (error.status === 409) setFailed("moderated");
          else setFailed(error.status === 404 && visibility === "trip" ? "trip" : "error");
        },
      },
    );
  };
  const submit = () => {
    if (!ready || save.isPending || turningOn) return;
    setFailed(null);
    if (visibility === "public" && privateProfile) setAsking(true);
    else send();
  };
  /** «Sí»: primero enciende «Perfil público» y, si va bien, guarda la lista. */
  const turnOnAndSend = async () => {
    setAsking(false);
    setTurningOn(true);
    const result = await saveProfile({ preferences: { privacy: { publicProfile: true } } });
    setTurningOn(false);
    if (result.ok) send();
    else setFailed("profile");
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.crumb}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel={t("guardados.newListScreen.back")}
            onPress={goBack}
          />
          <NativeText style={styles.crumbText}>{t("guardados.newListScreen.crumb")}</NativeText>
        </View>
        <NativeText accessibilityRole="header" style={styles.title}>
          {t(
            initial === null
              ? "guardados.newListScreen.title"
              : "guardados.newListScreen.editTitle",
          )}
        </NativeText>
        <TextField
          label={t("guardados.newListScreen.name")}
          value={name}
          onChangeText={setName}
          maxLength={NAME_MAX}
          autoCapitalize="sentences"
          returnKeyType="done"
        />
        <NativeText style={styles.label}>{t("guardados.newListScreen.visibility")}</NativeText>
        <View accessibilityRole="radiogroup" style={styles.options}>
          <Option
            label={t("guardados.newListScreen.private.label")}
            hint={t("guardados.newListScreen.private.hint")}
            checked={visibility === "private"}
            onPress={() => {
              setVisibility("private");
              setTripId(null);
            }}
          />
          <Option
            label={t("guardados.newListScreen.trip.label")}
            hint={t("guardados.newListScreen.trip.hint")}
            checked={visibility === "trip"}
            onPress={() => {
              setVisibility("trip");
            }}
          />
          {canBePublic ? (
            <Option
              label={t("guardados.newListScreen.public.label")}
              hint={t("guardados.newListScreen.public.hint")}
              checked={visibility === "public"}
              onPress={() => {
                setVisibility("public");
                setTripId(null);
              }}
            />
          ) : null}
        </View>
        {moderated ? (
          <NativeText style={[styles.note, styles.moderated]}>
            {t("guardados.newListScreen.moderated")}
          </NativeText>
        ) : null}
        {visibility === "trip" ? (
          <View style={styles.trips}>
            <NativeText style={styles.label}>{t("guardados.newListScreen.pickTrip")}</NativeText>
            {trips.isError ? (
              <NativeText style={styles.note}>{t("guardados.newListScreen.tripsError")}</NativeText>
            ) : openTrips.length === 0 && trips.data !== undefined ? (
              <NativeText style={styles.note}>{t("guardados.newListScreen.noTrips")}</NativeText>
            ) : (
              <View accessibilityRole="radiogroup" style={styles.tripList}>
                {openTrips.map((trip) => (
                  <RadioRow
                    key={trip.id}
                    label={trip.name}
                    checked={tripId === trip.id}
                    onPress={() => {
                      setTripId(trip.id);
                    }}
                  />
                ))}
              </View>
            )}
          </View>
        ) : null}
        {failed === null ? null : (
          <NativeText accessibilityRole="alert" style={styles.error}>
            {t(
              failed === "trip"
                ? "guardados.newListScreen.tripNotFound"
                : failed === "profile"
                  ? "guardados.newListScreen.profileError"
                  : failed === "moderated"
                    ? "guardados.newListScreen.moderated"
                    : initial === null
                      ? "guardados.newListScreen.error"
                      : "guardados.newListScreen.saveError",
            )}
          </NativeText>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          variant="accent"
          label={t(
            initial === null ? "guardados.newListScreen.create" : "guardados.newListScreen.save",
          )}
          loading={save.isPending || turningOn}
          onPress={submit}
        />
      </View>
      <PublicProfileDialog
        visible={asking}
        onYes={() => void turnOnAndSend()}
        onNo={() => {
          setAsking(false);
          setVisibility("private");
        }}
      />
    </View>
  );
}

/**
 * «Tu perfil pasará a ser público»: una lista pública necesita un perfil donde verse. «Sí» lo
 * enciende y guarda la lista; «No» (también el «atrás» de Android) la deja en «Solo yo».
 */
function PublicProfileDialog({
  visible,
  onYes,
  onNo,
}: {
  visible: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onNo}>
      <View style={styles.overlay}>
        <View accessibilityRole="alert" accessibilityViewIsModal style={styles.dialog}>
          <NativeText accessibilityRole="header" style={styles.dialogTitle}>
            {t("guardados.newListScreen.publicDialog.title")}
          </NativeText>
          <NativeText style={styles.dialogBody}>
            {t("guardados.newListScreen.publicDialog.body")}
          </NativeText>
          <Button label={t("guardados.newListScreen.publicDialog.yes")} onPress={onYes} />
          <Button
            variant="secondary"
            label={t("guardados.newListScreen.publicDialog.no")}
            onPress={onNo}
          />
        </View>
      </View>
    </Modal>
  );
}

/** Opción de «Quién la ve» (boceto NuevaLista): nombre y explicación, con borde verde si está elegida. */
function Option({
  label,
  hint,
  checked,
  onPress,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onPress: () => void;
}) {
  const border: ViewStyle = { borderColor: checked ? colors.accent : colors.border };
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}. ${hint}`}
      accessibilityState={{ checked, selected: checked }}
      onPress={onPress}
      style={[styles.option, border]}
    >
      <View style={[styles.radio, checked && styles.radioChecked]}>
        {checked ? <View style={styles.dot} /> : null}
      </View>
      <View style={styles.optionTexts}>
        <NativeText style={styles.optionLabel}>{label}</NativeText>
        <NativeText style={styles.optionHint}>{hint}</NativeText>
      </View>
    </Pressable>
  );
}

const RADIO = 22;
const DOT = 12;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { paddingTop: spacing.lg3, paddingHorizontal: spacing.lg3, paddingBottom: spacing.xl },
  crumb: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  crumbText: { ...typography.caption, flex: 1, color: colors.textSecondary },
  title: { ...typography.largeTitle, color: colors.text, marginBottom: spacing.lg },
  label: {
    ...typography.labelSmall,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  options: { gap: spacing.sm },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 60,
    backgroundColor: colors.white,
    borderWidth: borderWidth.strong,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md2,
  },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: borderWidth.mark,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  radioChecked: { borderColor: colors.accent },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.accent },
  optionTexts: { flex: 1 },
  optionLabel: { ...typography.bodyStrong, fontSize: 14.5, color: colors.text },
  optionHint: { ...typography.captionSmall, color: colors.textSecondary },
  trips: { marginTop: spacing.lg },
  tripList: { gap: spacing.sm },
  note: { ...typography.caption, color: colors.textSecondary },
  moderated: { marginTop: spacing.sm },
  error: { ...typography.caption, color: colors.danger, marginTop: spacing.md },
  overlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.xl + spacing.xs,
    backgroundColor: colors.overlay,
  },
  // Como el diálogo de descartar de @app/ui (boceto Descartar), con «Sí» y «No».
  dialog: {
    gap: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg4,
    paddingBottom: spacing.md,
  },
  dialogTitle: { ...typography.dialogTitle, color: colors.text, marginBottom: spacing.xs },
  dialogBody: { ...typography.bodyText, color: colors.textBody, marginBottom: spacing.md2 },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
  },
});
