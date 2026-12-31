import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { TextAction } from "../../ui";
import { StateScreen } from "../sistema";
import { ApiFailure } from "../viajes";
import type { SavedList, SavedPlace } from "./api";
import {
  useAddListItem,
  useDeleteList,
  useList,
  useRemoveListItem,
  useSavedPlaces,
  useSavedPlans,
} from "./hooks";
import { ItemRow, placeDetail } from "./SavedParts";

/**
 * Una lista (sin boceto propio: las piezas son las de Guardados): su nombre, quién la ve, los planes
 * y lugares que lleva (se abren y se quitan), «Añadir» de lo que ya está guardado y «Eliminar
 * lista». La API deja eliminarla solo a quien la creó: si no es esa persona, lo dice (403). Quien
 * la creó la edita («Editar»: nombre y quién la ve) y, si es pública, ve cómo la ven los demás.
 */
export function ListScreen({ listId }: { listId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const toLists = () => {
    router.dismissTo("/guardados?pestana=listas");
  };
  const goBack = useGoBack("/guardados?pestana=listas");
  const query = useList(listId);
  if (query.data === undefined) {
    if (query.isError) {
      const gone = query.error instanceof ApiFailure && query.error.status === 404;
      return (
        <StateScreen
          kind="error"
          title={gone ? t("guardados.list.notFoundTitle") : undefined}
          message={gone ? t("guardados.list.notFoundBody") : t("guardados.list.loadError")}
          primary={
            gone
              ? { label: t("guardados.list.toGuardados"), onPress: toLists }
              : {
                  label: t("state.retry"),
                  onPress: () => {
                    void query.refetch();
                  },
                }
          }
        />
      );
    }
    return <StateScreen kind="loading" />;
  }
  return <Content list={query.data} onBack={goBack} onDeleted={toLists} />;
}

function Content({
  list,
  onBack,
  onDeleted,
}: {
  list: SavedList;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const remove = useRemoveListItem(list.id);
  const add = useAddListItem(list.id);
  const del = useDeleteList(list.id);
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [failed, setFailed] = useState(false);

  const fail = (error: ApiFailure) => {
    setForbidden(error.status === 403);
    setFailed(error.status !== 403);
  };
  const succeeded = () => {
    setForbidden(false);
    setFailed(false);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <CircleIconButton
          icon="chevron-left"
          accessibilityLabel={t("guardados.list.back")}
          onPress={onBack}
        />
        <NativeText style={styles.visibility}>
          {t(
            list.visibility === "trip"
              ? "guardados.list.group"
              : list.visibility === "public"
                ? "guardados.list.public"
                : "guardados.list.private",
          )}
        </NativeText>
        {list.mine ? (
          <TextAction
            label={t("guardados.list.edit")}
            onPress={() => {
              router.push(`/guardados/listas/${list.id}/editar` as Href);
            }}
          />
        ) : null}
      </View>
      <NativeText accessibilityRole="header" style={styles.title}>
        {list.name}
      </NativeText>

      {list.items.length === 0 ? (
        <View style={styles.empty}>
          <NativeText style={styles.emptyTitle}>{t("guardados.list.empty")}</NativeText>
          <NativeText style={styles.emptyHint}>{t("guardados.list.emptyHint")}</NativeText>
        </View>
      ) : (
        list.items.map((item) => {
          if (item.plan !== null) {
            const plan = item.plan;
            return (
              <ItemRow
                key={item.id}
                id={plan.id}
                title={plan.title}
                detail={plan.city}
                onPress={() => {
                  router.push(`/planes/${plan.id}`);
                }}
                remove={{
                  label: t("guardados.list.remove", { name: plan.title }),
                  onPress: () => {
                    remove.mutate(item.id, { onSuccess: succeeded, onError: fail });
                  },
                }}
              />
            );
          }
          if (item.place === null) return null;
          const place = item.place;
          return (
            <ItemRow
              key={item.id}
              id={place.id}
              title={place.name}
              detail={placeDetail(place)}
              onPress={() => {
                router.push(`/planes/${place.planId}`);
              }}
              remove={{
                label: t("guardados.list.remove", { name: place.name }),
                onPress: () => {
                  remove.mutate(item.id, { onSuccess: succeeded, onError: fail });
                },
              }}
            />
          );
        })
      )}

      <View style={styles.actions}>
        {list.visibility === "public" ? (
          <Button
            variant="secondary"
            icon="globe"
            label={t("guardados.list.seePublic")}
            onPress={() => {
              router.push(`/listas/${list.id}` as Href);
            }}
          />
        ) : null}
        <Button
          variant="secondary"
          icon={adding ? undefined : "plus"}
          label={adding ? t("guardados.list.done") : t("guardados.list.add")}
          onPress={() => {
            setAdding(!adding);
          }}
        />
        {adding ? (
          <Adder
            list={list}
            onAdd={(item) => {
              add.mutate(item, { onSuccess: succeeded, onError: fail });
            }}
          />
        ) : null}
        {!list.mine ? null : confirming ? (
          <View style={styles.confirm}>
            <NativeText style={styles.confirmTitle}>{t("guardados.list.deleteTitle")}</NativeText>
            <NativeText style={styles.confirmBody}>{t("guardados.list.deleteBody")}</NativeText>
            <Button
              variant="danger"
              label={t("guardados.list.deleteConfirm")}
              loading={del.isPending}
              onPress={() => {
                setForbidden(false);
                setFailed(false);
                del.mutate(undefined, { onSuccess: onDeleted, onError: fail });
              }}
            />
            <Button
              variant="secondary"
              label={t("guardados.list.cancel")}
              onPress={() => {
                setConfirming(false);
              }}
            />
          </View>
        ) : (
          <Button
            variant="text"
            label={t("guardados.list.delete")}
            onPress={() => {
              setConfirming(true);
            }}
          />
        )}
        {forbidden ? (
          <NativeText accessibilityRole="alert" style={styles.error}>
            {t("guardados.list.deleteForbidden")}
          </NativeText>
        ) : null}
        {failed ? (
          <NativeText accessibilityRole="alert" style={styles.error}>
            {t("guardados.list.error")}
          </NativeText>
        ) : null}
      </View>
    </ScrollView>
  );
}

const placeKey = (place: SavedPlace) =>
  `${place.planId}|${place.name}|${String(place.lat)}|${String(place.lng)}`;

/** Lo guardado que aún no está en la lista: se añade con un toque. */
function Adder({
  list,
  onAdd,
}: {
  list: SavedList;
  onAdd: (item: { planId: string } | { placeId: string }) => void;
}) {
  const { t } = useTranslation();
  const plans = useSavedPlans();
  const places = useSavedPlaces();
  // Un lugar de la lista puede ser el de otro miembro: se compara por lo que es (la parada), no por
  // el identificador de cada copia.
  const planIds = new Set(list.items.flatMap((item) => (item.plan === null ? [] : [item.plan.id])));
  const placeKeys = new Set(
    list.items.flatMap((item) => (item.place === null ? [] : [placeKey(item.place)])),
  );
  const freePlans = (plans.data ?? []).filter((plan) => !planIds.has(plan.id));
  const freePlaces = (places.data ?? []).filter((place) => !placeKeys.has(placeKey(place)));
  if (freePlans.length === 0 && freePlaces.length === 0) {
    return <NativeText style={styles.emptyHint}>{t("guardados.list.nothingToAdd")}</NativeText>;
  }
  return (
    <View style={styles.adder}>
      {freePlans.map((plan) => (
        <Button
          key={plan.id}
          variant="secondary"
          icon="plus"
          label={plan.title}
          accessibilityLabel={t("guardados.list.addOne", { name: plan.title })}
          onPress={() => {
            onAdd({ planId: plan.id });
          }}
        />
      ))}
      {freePlaces.map((place) => (
        <Button
          key={place.id}
          variant="secondary"
          icon="plus"
          label={place.name}
          accessibilityLabel={t("guardados.list.addOne", { name: place.name })}
          onPress={() => {
            onAdd({ placeId: place.id });
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.lg3, paddingHorizontal: spacing.lg3, paddingBottom: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  visibility: { ...typography.caption, flex: 1, color: colors.textSecondary },
  title: { ...typography.largeTitle, color: colors.text, marginBottom: spacing.lg },
  empty: { gap: spacing.xs, marginBottom: spacing.lg },
  emptyTitle: { ...typography.bodyStrong, color: colors.text },
  emptyHint: { ...typography.caption, color: colors.textSecondary },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  adder: { gap: spacing.sm },
  confirm: {
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  confirmTitle: { ...typography.bodyStrong, color: colors.text },
  confirmBody: { ...typography.caption, color: colors.textSecondary },
  error: { ...typography.caption, color: colors.danger },
});
