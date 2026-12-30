import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  DiscardDialog,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useConfirmDiscard } from "../../../navigation/useConfirmDiscard";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, FieldError } from "../../../ui";
import { useSession } from "../../identidad";
import {
  addMedia,
  type MediaItem,
  mediaError,
  MediaTile,
  MediaViewer,
  photoUri,
  pickMediaFromGallery,
  removeUpload,
  retryUpload,
  type UploadEntry,
  useUploads,
  useUploadsProfileId,
  videoPosterUri,
  videoUri,
  type ViewerMedia,
} from "../../medios";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { uuidv7 } from "../../viajes";
import { planMediaUri } from "../api";
import { type Item, itemsOf, STOP_MAX_PHOTOS, STOP_MAX_VIDEOS, tripItem } from "./album";
import { isBlurredCopy, originalOf, tileSourceOf } from "./blurredCopies";
import { SaveStatus, useSaveErrorText } from "./parts";
import { type PeopleAnswer, PeopleSheet } from "./PeopleSheet";
import { type StopContext, WithStopMedia } from "./StopMedia";
import { useStopSelection } from "./useStopSelection";

/**
 * Las fotos y vídeos de una parada al publicar (boceto PublicarParada): se marca lo que se publica,
 * se ordena (la primera es la portada) y se sigue a la parada siguiente. Antes de guardar lo recién
 * marcado se pregunta si sale alguien: hasta que hay respuesta solo vive en esta pantalla, así que
 * ni el autoguardado ni la copia del móvil lo llevan.
 */
export function StopMediaScreen({
  planId,
  stopId,
  ask,
}: {
  planId: string;
  stopId: string;
  /** Solo para comparar con los bocetos: abre la pregunta con fotos ya marcadas (1 o 2). */
  ask?: string | undefined;
}) {
  return (
    <WithStopMedia planId={planId} stopId={stopId}>
      {(context) => <Stop key={stopId} context={context} ask={ask} />}
    </WithStopMedia>
  );
}

/** Una tesela: una foto o un vídeo, sea original, difuminada, ya publicada o recién subida. */
type Tile = {
  /** La foto del viaje de la que sale: la original y sus copias son una sola tesela. */
  key: string;
  source: Item["source"];
  view: MediaItem;
  /** Lo que se está subiendo desde la galería (o acaba de subirse). */
  upload: UploadEntry | undefined;
  /** De un recuerdo «Solo tú»: lleva candado y no se publica sin decirlo. */
  private: boolean;
};

const busy = (tile: Tile) => tile.upload !== undefined && tile.upload.status !== "done";

function Stop({ context, ask }: { context: StopContext; ask: string | undefined }) {
  const { draft, tools, stop, tripId, trip, placement, candidates, media } = context;
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const saveErrorText = useSaveErrorText();
  const goBack = useGoBack(`/publicar/${draft.planId}/paradas`);
  const profileId = useUploadsProfileId();
  const { session } = useSession();
  const { items, setItems, persist, autosave } = useStopSelection(draft, tools, stop.id);
  const uploads = useUploads({ planId: draft.planId }).items.filter(
    (entry) =>
      (entry.target.kind === "tripPhoto" || entry.target.kind === "tripVideo") &&
      entry.target.stopId === placement?.stopId,
  );

  const keyOf = (item: Pick<Item, "source">) => originalOf(draft, item.source.mediaId);
  const savedKeys = items.map(keyOf);
  // Solo en la maqueta (para comparar con los bocetos): marca fotos que el autor no ha elegido.
  const [demo] = useState((): string[] => {
    if (process.env.EXPO_PUBLIC_MAQUETA === "1") {
      if (ask !== undefined) {
        return candidates
          .filter((one) => one.kind === "photo" && !savedKeys.includes(one.id))
          .slice(0, 3)
          .map((one) => one.id);
      }
    }
    return [];
  });
  // Recién marcadas, sin contestar: solo viven aquí.
  const [marked, setMarked] = useState<string[]>(demo);
  // Lo que se desmarcó del borrador: ya estaba contestado y vuelve sin preguntar.
  const [answered, setAnswered] = useState<Record<string, Item>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [asking, setAsking] = useState<string[] | null>(demo.length > 0 ? demo : null);
  const [moving, setMoving] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [touched, setTouched] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo de «Solo tú» que se ha tocado, a la espera de que se confirme.
  const [secret, setSecret] = useState<Tile | null>(null);

  const headers = { Authorization: `Bearer ${session?.accessToken ?? ""}` };
  const keys = [
    ...new Set([
      ...candidates.map((one) => originalOf(draft, one.id)),
      ...uploads.map((entry) => entry.id),
      ...savedKeys,
      ...Object.keys(answered),
      ...marked,
    ]),
  ];
  const tiles: Tile[] = keys.map((key) => {
    const source =
      items.find((item) => keyOf(item) === key)?.source ??
      answered[key]?.source ??
      tileSourceOf(draft, key);
    const upload = uploads.find((entry) => entry.id === key);
    const target = upload?.target;
    const video = target?.kind === "tripVideo";
    const uploaded = candidates.some((one) => one.id === key);
    // Mientras sube (o hasta que la lista la trae), se pinta con lo que dice la cola.
    const view: MediaItem =
      upload === undefined || (upload.status === "done" && uploaded)
        ? media(source)
        : {
            id: key,
            kind: video ? "video" : "photo",
            durationSeconds: video ? target.durationSeconds : null,
            source:
              upload.status !== "done"
                ? upload.thumbUri === null
                  ? null
                  : { uri: upload.thumbUri }
                : video
                  ? { uri: videoPosterUri(tripId ?? "", key), headers }
                  : media(source).source,
          };
    const isPrivate = candidates.some((one) => one.private && originalOf(draft, one.id) === key);
    return { key, source, upload, view: { ...view, id: key }, private: isPrivate };
  });
  const tileOf = (key: string) => tiles.find((tile) => tile.key === key);

  // Lo que se subió desde la galería entra marcado cuando la cola lo da por hecho.
  const uploadedKeys = uploads.filter((entry) => entry.status === "done").map((entry) => entry.id);
  const pending = [...new Set([...marked, ...uploadedKeys])].filter(
    (key) => !savedKeys.includes(key),
  );
  const chosen = [...new Set([...savedKeys, ...pending])];
  const ordered = [
    ...order.filter((key) => chosen.includes(key)),
    ...chosen.filter((key) => !order.includes(key)),
  ];
  const { dialog, allowLeave } = useConfirmDiscard(
    marked.some((key) => !savedKeys.includes(key)),
    "marks",
  );

  /** Lo que se guarda, en el orden de la pantalla: lo contestado y lo que ya estaba. */
  const commit = (answers: Record<string, PeopleAnswer>, from: Item[] = items) =>
    ordered.flatMap((key): Item[] => {
      const kept = from.filter((item) => originalOf(draft, item.source.mediaId) === key);
      if (kept.length > 0) return kept;
      const people = answers[key];
      const tile = tileOf(key);
      if (tile === undefined || (people !== "none" && people !== "permission")) return [];
      // Lo de «Solo tú» solo llega aquí confirmado («Marcarlo»): se guarda que se confirmó.
      return [
        {
          ...tripItem(stop.id, tile.source.mediaId),
          source: tile.source,
          people,
          ...(tile.private ? { privateConfirmed: true } : {}),
        },
      ];
    });

  const forget = (done: string[]) => {
    if (profileId === null) return;
    for (const entry of uploads) {
      if (done.includes(entry.id)) void removeUpload(profileId, entry.id);
    }
  };

  const all = draft.itinerary.flatMap((day) => day.stops);
  const nextStop = all[all.findIndex((one) => one.id === stop.id) + 1];
  const advance = () => {
    allowLeave();
    if (nextStop === undefined) goBack();
    else router.replace(`/publicar/${draft.planId}/fotos/${nextStop.id}`);
  };

  /** Guarda `next` y devuelve si ha ido bien. */
  const store = async (next: Item[]) => {
    setError(null);
    setSending(true);
    setItems(next);
    const failure = await persist(next);
    setSending(false);
    if (failure !== null) setError(saveErrorText(draft, failure));
    return failure === null;
  };

  // Las que hay que difuminar, de una en una: al volver de cada una se sigue con la siguiente.
  const blurring = useRef<{ key: string; mediaId: string }[]>([]);
  const blur = (mediaId: string) => {
    router.push(`/publicar/${draft.planId}/difuminar/${mediaId}?parada=${stop.id}`);
  };

  const answer = async (answers: Record<string, PeopleAnswer>) => {
    setAsking(null);
    const next = commit(answers);
    const toBlur = ordered.flatMap((key) => {
      const tile = tileOf(key);
      return answers[key] === "blurred" && tile !== undefined
        ? [{ key, mediaId: tile.source.mediaId }]
        : [];
    });
    const blurKeys = toBlur.map((one) => one.key);
    const settled = Object.keys(answers).filter((key) => !blurKeys.includes(key));
    setMarked(blurKeys);
    setOrder(ordered.filter((key) => answers[key] !== "skip"));
    forget(settled);
    if (!(await store(next))) return;
    blurring.current = toBlur;
    const [first] = toBlur;
    if (first === undefined) advance();
    else blur(first.mediaId);
  };

  const back = () => {
    const [current, ...rest] = blurring.current;
    if (current === undefined) return;
    const latest = itemsOf((tools.cached() ?? draft).selection, stop.id);
    const done = latest.some(
      (item) => item.people === "blurred" && originalOf(draft, item.source.mediaId) === current.key,
    );
    // Volvió sin difuminar: esa sigue marcada y sin contestar.
    blurring.current = done ? rest : [];
    if (!done) return;
    setMarked((keys) => keys.filter((key) => key !== current.key));
    forget([current.key]);
    const [next] = rest;
    if (next !== undefined) {
      blur(next.mediaId);
      return;
    }
    // La difuminada entra al final del borrador: se deja donde estaba su original.
    void store(commit({}, latest)).then((ok) => {
      if (ok) advance();
    });
  };
  const onReturn = useRef(back);
  useEffect(() => {
    onReturn.current = back;
  });
  useFocusEffect(
    useCallback(() => {
      onReturn.current();
    }, []),
  );

  const forward = () => {
    const unanswered = pending.filter((key) => tileOf(key) !== undefined);
    if (unanswered.length > 0) {
      setAsking(ordered.filter((key) => unanswered.includes(key)));
      return;
    }
    void store(commit({})).then((ok) => {
      if (ok) advance();
    });
  };

  const isVideo = (key: string) => tileOf(key)?.view.kind === "video";
  const fits = (key: string, taken: string[]) => {
    const video = isVideo(key);
    const same = taken.filter((other) => isVideo(other) === video).length;
    return same < (video ? STOP_MAX_VIDEOS : STOP_MAX_PHOTOS);
  };
  const limitText = (video: boolean) =>
    t(video ? "planes.publish.media.maxVideos" : "planes.publish.media.maxPhotos");

  /** Marca las que se pueda: las contestadas y las difuminadas entran; las demás se preguntarán. */
  const tick = (wanted: Tile[]) => {
    setError(null);
    const taken = [...ordered];
    const restored: Item[] = [];
    const fresh: string[] = [];
    for (const tile of wanted) {
      if (!fits(tile.key, taken)) {
        setError(limitText(tile.view.kind === "video"));
        continue;
      }
      taken.push(tile.key);
      const before =
        answered[tile.key] ??
        (isBlurredCopy(draft, tile.source.mediaId)
          ? {
              ...tripItem(stop.id, tile.source.mediaId),
              source: tile.source,
              people: "blurred" as const,
            }
          : undefined);
      if (before === undefined) fresh.push(tile.key);
      // Lo de «Solo tú» solo se marca tras confirmarlo: vuelve confirmado.
      else restored.push(tile.private ? { ...before, privateConfirmed: true } : before);
    }
    setOrder(taken);
    if (restored.length > 0) setItems([...items, ...restored]);
    if (fresh.length > 0) setMarked((keys) => [...keys, ...fresh]);
  };

  const toggle = (tile: Tile) => {
    setTouched(tile.key);
    setMoving(null);
    if (!ordered.includes(tile.key)) {
      if (tile.private) setSecret(tile);
      else tick([tile]);
      return;
    }
    setError(null);
    setOrder(ordered.filter((key) => key !== tile.key));
    setMarked((keys) => keys.filter((key) => key !== tile.key));
    const item = items.find((one) => keyOf(one) === tile.key);
    if (item !== undefined) {
      setAnswered({ ...answered, [tile.key]: item });
      setItems(items.filter((one) => keyOf(one) !== tile.key));
    }
    forget([tile.key]);
  };

  /** Tocar una de la fila y luego otra la pone en su sitio. */
  const move = (key: string) => {
    if (moving === null || moving === key) {
      setMoving(moving === key ? null : key);
      return;
    }
    const next = [...ordered];
    const to = next.indexOf(key);
    next.splice(to, 0, ...next.splice(next.indexOf(moving), 1));
    setOrder(next);
    setMoving(null);
    setItems(next.flatMap((one) => items.filter((item) => keyOf(item) === one)));
  };

  const fromGallery = async () => {
    if (trip === null || placement === null || profileId === null) return;
    setError(null);
    setPicking(true);
    try {
      const assets = await pickMediaFromGallery();
      if (assets === null) return;
      const count = { photo: 0, video: 0 };
      for (const key of [
        ...ordered,
        ...uploads.filter((e) => e.status !== "done").map((e) => e.id),
      ])
        count[isVideo(key) ? "video" : "photo"] += 1;
      // Lo que no cabe: el tope de cada clase que se ha pasado.
      const over: boolean[] = [];
      const room = assets.filter((asset) => {
        const video = asset.type === "video";
        const kind = video ? "video" : "photo";
        if (count[kind] >= (video ? STOP_MAX_VIDEOS : STOP_MAX_PHOTOS)) {
          over.push(video);
          return false;
        }
        count[kind] += 1;
        return true;
      });
      const failed = await addMedia(
        trip,
        profileId,
        room.map((asset) => ({ id: uuidv7(), asset, place: placement })),
        { planId: draft.planId },
      );
      if (failed.size > 0) setError(mediaError(t, [...failed.values()]));
      else if (over[0] !== undefined) setError(limitText(over[0]));
    } catch {
      setError(t("medios.pick.galleryError"));
    } finally {
      setPicking(false);
    }
  };

  const viewable: ViewerMedia[] = tiles.map(({ view, source, key }) => {
    const planCopy = source.kind === "plan";
    const id = source.mediaId;
    const full = (variant: "imagen" | "video") => ({
      uri: planMediaUri(draft.planId, id, variant),
      headers,
    });
    if (view.kind === "video") {
      return {
        ...view,
        image: view.source,
        video: {
          ...(planCopy || tripId === null ? full("video") : { uri: videoUri(tripId, id), headers }),
          poster: view.source,
        },
      };
    }
    const local = view.source !== null && view.source.headers === undefined;
    return {
      ...view,
      id: key,
      image: local
        ? view.source
        : planCopy || tripId === null
          ? full("imagen")
          : { uri: photoUri(tripId, id, "image"), headers },
    };
  });
  const open = (key: string | null) => {
    setViewing(
      Math.max(
        0,
        tiles.findIndex((tile) => tile.key === key),
      ),
    );
  };

  const day = draft.itinerary.find((one) => one.day === context.day);
  const nameOf = (tile: Tile, number: number) => {
    const name = t(
      tile.view.kind === "video" ? "planes.publish.media.video" : "planes.publish.media.photo",
      { number },
    );
    return tile.private ? t("planes.publish.media.secretName", { name }) : name;
  };

  return (
    <>
      <AuthScreen
        label={t("planes.publish.media.stepPlace", {
          day: context.day,
          number: context.number,
          total: day?.stops.length ?? context.number,
        })}
        title={stop.name}
        subtitle={t("planes.publish.media.stopHint")}
        onBack={goBack}
        gap={spacing.xs}
        notice={<SaveStatus autosave={autosave} />}
        footer={
          <>
            {error === null ? null : <FieldError message={error} />}
            <Button
              label={t(
                nextStop === undefined
                  ? "planes.publish.media.done"
                  : "planes.publish.media.nextStop",
              )}
              disabled={!online || sending}
              onPress={forward}
            />
            <NeedsNetwork />
          </>
        }
      >
        {ordered.length === 0 ? null : (
          <View style={styles.strip}>
            {ordered.map((key, index) => {
              const tile = tileOf(key);
              if (tile === undefined) return null;
              const name = t("planes.publish.media.inOrder", {
                name: nameOf(tile, index + 1),
              });
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={
                    index === 0 ? t("planes.publish.media.coverOf", { name }) : name
                  }
                  accessibilityHint={t("planes.publish.media.moveHint")}
                  accessibilityState={{ selected: moving === key }}
                  onPress={() => {
                    move(key);
                  }}
                  style={[styles.thumb, moving === key && styles.moving]}
                >
                  <View pointerEvents="none" style={styles.fill}>
                    <MediaTile item={tile.view} onPress={() => undefined} style={styles.fill} />
                  </View>
                  {tile.private ? (
                    <View pointerEvents="none" style={styles.secret}>
                      <Icon name="lock" size={LOCK_ICON} color={colors.white} />
                    </View>
                  ) : null}
                  {index === 0 ? (
                    <View pointerEvents="none" style={styles.cover}>
                      <NativeText style={styles.coverText}>
                        {t("planes.publish.media.cover")}
                      </NativeText>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
            <NativeText style={styles.orderHint}>{t("planes.publish.media.orderHint")}</NativeText>
          </View>
        )}
        <View style={styles.bar}>
          <NativeText style={styles.count}>
            {t("planes.publish.media.chosen", { count: ordered.length })}
          </NativeText>
          {tiles.length === 0 ? null : (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  open(touched);
                }}
                style={styles.action}
              >
                <NativeText style={styles.actionText}>
                  {t("planes.publish.media.viewLarge")}
                </NativeText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  // Lo de «Solo tú» solo se marca a mano, confirmándolo.
                  tick(
                    tiles.filter(
                      (tile) => !busy(tile) && !tile.private && !ordered.includes(tile.key),
                    ),
                  );
                }}
                style={styles.action}
              >
                <NativeText style={styles.actionText}>
                  {t("planes.publish.media.chooseAll")}
                </NativeText>
              </Pressable>
            </>
          )}
        </View>
        <View style={styles.grid}>
          <View style={styles.cell}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("planes.publish.media.gallery")}
              accessibilityState={{ disabled: placement === null || picking }}
              disabled={placement === null || picking}
              onPress={() => void fromGallery()}
              style={[styles.square, styles.add, placement === null && styles.off]}
            >
              <Icon name="image" size={iconSize.row} color={colors.accent} />
              <NativeText style={styles.addText}>{t("planes.publish.media.gallery")}</NativeText>
            </Pressable>
          </View>
          {tiles.map((tile, index) => (
            <View key={tile.key} style={styles.cell}>
              {busy(tile) ? (
                <Uploading
                  tile={tile}
                  onRetry={() => {
                    if (profileId !== null) void retryUpload(profileId, tile.key);
                  }}
                  onRemove={() => {
                    forget([tile.key]);
                  }}
                />
              ) : (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={nameOf(tile, index + 1)}
                  accessibilityState={{ checked: ordered.includes(tile.key) }}
                  disabled={sending}
                  onPress={() => {
                    toggle(tile);
                  }}
                  onLongPress={() => {
                    open(tile.key);
                  }}
                  style={styles.square}
                >
                  <View pointerEvents="none" style={styles.fill}>
                    <MediaTile item={tile.view} onPress={() => undefined} style={styles.fill} />
                  </View>
                  {ordered.includes(tile.key) ? <View style={styles.ring} /> : null}
                  <View style={[styles.check, !ordered.includes(tile.key) && styles.unchecked]}>
                    {ordered.includes(tile.key) ? (
                      <Icon name="check" size={iconSize.action} color={colors.white} />
                    ) : null}
                  </View>
                  {tile.private ? (
                    <View style={styles.secret}>
                      <Icon name="lock" size={LOCK_ICON} color={colors.white} />
                      <NativeText style={styles.coverText}>{t("medios.album.private")}</NativeText>
                    </View>
                  ) : null}
                  {tile.upload?.status === "done" && !savedKeys.includes(tile.key) ? (
                    <View style={styles.unanswered}>
                      <NativeText style={styles.unansweredText}>
                        {t("planes.publish.media.unanswered")}
                      </NativeText>
                    </View>
                  ) : null}
                  {isBlurredCopy(draft, tile.source.mediaId) ? (
                    <View style={styles.blurred}>
                      <NativeText style={styles.coverText}>
                        {t("planes.publish.media.blurred")}
                      </NativeText>
                    </View>
                  ) : null}
                </Pressable>
              )}
            </View>
          ))}
        </View>
        {placement === null ? (
          <NativeText style={styles.note}>
            {t(
              tripId === null ? "planes.publish.media.noTrip" : "planes.publish.media.stopChanged",
            )}
          </NativeText>
        ) : (
          <NativeText style={styles.note}>{t("planes.publish.media.albumToo")}</NativeText>
        )}
      </AuthScreen>
      {asking === null ? null : (
        <PeopleSheet
          photos={asking.flatMap((key) => tileOf(key)?.view ?? [])}
          privateIds={asking.filter((key) => tileOf(key)?.private === true)}
          initialMarked={demo.length === 0 ? [] : asking.slice(1, 2)}
          initialStep={demo.length > 0 && ask === "2" ? 1 : 0}
          onDone={(answers) => void answer(answers)}
        />
      )}
      {viewing === null ? null : (
        <Modal
          visible
          animationType="fade"
          onRequestClose={() => {
            setViewing(null);
          }}
        >
          <MediaViewer
            media={viewable}
            start={viewing}
            onClose={() => {
              setViewing(null);
            }}
            position={(index) => `${String(index + 1)} / ${String(viewable.length)}`}
            title={() => stop.name}
            byline={() => ""}
            isPrivate={(index) => tiles[index]?.private === true}
          />
        </Modal>
      )}
      <DiscardDialog
        visible={secret !== null}
        title={t("planes.publish.media.secretTitle")}
        message={t("planes.publish.media.secretBody")}
        keepLabel={t("planes.publish.media.secretKeep")}
        discardLabel={t("planes.publish.media.secretConfirm")}
        onKeep={() => {
          setSecret(null);
        }}
        onDiscard={() => {
          if (secret !== null) tick([secret]);
          setSecret(null);
        }}
      />
      {dialog}
    </>
  );
}

/** Lo que aún sube (o no ha podido): su avance o «Reintentar» y «Quitar». */
function Uploading({
  tile,
  onRetry,
  onRemove,
}: {
  tile: Tile;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const upload = tile.upload;
  const failed = upload?.status === "failed";
  return (
    <View style={styles.square}>
      <View pointerEvents="none" style={styles.fill}>
        <MediaTile item={tile.view} onPress={() => undefined} style={styles.fill} />
      </View>
      <View style={styles.veil}>
        {failed ? (
          <>
            {(
              [
                [t("state.retry"), onRetry],
                [t("planes.publish.media.drop"), onRemove],
              ] as const
            ).map(([label, onPress]) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={onPress}
                style={styles.veilButton}
              >
                <NativeText style={styles.veilText}>{label}</NativeText>
              </Pressable>
            ))}
          </>
        ) : (
          <NativeText accessibilityLiveRegion="polite" style={styles.veilText}>
            {upload?.status === "uploading"
              ? t("planes.publish.media.progress", {
                  percent: Math.round(upload.progress * 100),
                })
              : t("medios.stop.tile.queued")}
          </NativeText>
        )}
      </View>
    </View>
  );
}

const THUMB = 64;
const CHECK = 24;
const GAP = spacing.xs;
const LOCK_ICON = 11;

const styles = StyleSheet.create({
  strip: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.input, overflow: "hidden" },
  moving: { borderWidth: 3, borderColor: colors.accent },
  fill: { flex: 1 },
  cover: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.accent,
    alignItems: "center",
    paddingVertical: spacing.xxs,
  },
  coverText: { ...typography.captionTinyStrong, color: colors.white },
  orderHint: {
    ...typography.captionTiny,
    color: colors.textSecondary,
    flex: 1,
    minWidth: 100,
    paddingLeft: spacing.xs,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.min,
  },
  count: { ...typography.labelSmall, color: colors.textSecondary, flex: 1 },
  action: { minHeight: controlHeight.min, justifyContent: "center" },
  actionText: { ...typography.labelSmall, color: colors.accent },
  grid: { flexDirection: "row", flexWrap: "wrap", margin: -GAP / 2 },
  cell: { width: "33.333%", padding: GAP / 2 },
  square: { aspectRatio: 1, borderRadius: radius.input - 2, overflow: "hidden" },
  add: {
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.accent,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs2,
  },
  off: { opacity: 0.5 },
  addText: { ...typography.captionTinyStrong, color: colors.accent, textAlign: "center" },
  ring: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
    borderColor: colors.accent,
    borderRadius: radius.input - 2,
  },
  check: {
    position: "absolute",
    right: spacing.xs2,
    top: spacing.xs2,
    width: CHECK,
    height: CHECK,
    borderRadius: CHECK / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  unchecked: {
    backgroundColor: colors.overlayLight,
    borderWidth: 2,
    borderColor: colors.white,
  },
  blurred: {
    position: "absolute",
    left: spacing.xs2,
    bottom: spacing.xs2,
    backgroundColor: colors.accent,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  unanswered: {
    position: "absolute",
    left: spacing.xs2,
    bottom: spacing.xs2,
    backgroundColor: colors.warningLight,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  unansweredText: { ...typography.captionTinyStrong, color: colors.warning },
  veil: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.overlayLight,
  },
  veilButton: {
    minHeight: controlHeight.min,
    minWidth: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  veilText: {
    ...typography.captionTinyStrong,
    color: colors.white,
    backgroundColor: colors.overlay,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    overflow: "hidden",
  },
  secret: {
    position: "absolute",
    left: spacing.xs2,
    top: spacing.xs2,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs2,
    backgroundColor: colors.overlay,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.xs2,
    paddingVertical: spacing.xxs,
  },
  note: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.sm },
});
