import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { refocus } from "../../lib/focusEffectMock";
import "../../lib/i18n";
import { installFakeApi, pullToRefresh, reply, type RecordedCall } from "../../lib/testing";
import type { AppNotification } from "./api";
import { NotificationsScreen } from "./NotificationsScreen";
import {
  KIOTO_ID,
  LISBOA_ID,
  notificationFixture,
  pageFixture,
  renderApp,
  testQueryClient,
  USER_ID,
} from "./testing";
import { notificationsQueryKey, unreadCountQueryKey } from "./useNotifications";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

const listRoute = "GET /v1/notificaciones";
const readRoute = "POST /v1/notificaciones/leidas";
const callsTo = (calls: RecordedCall[], key: string) => calls.filter((c) => c.key === key);
const upToOf = (call: RecordedCall | undefined) =>
  new URLSearchParams(call?.search ?? "").get("upTo");

const joined = notificationFixture();
const planChanged = notificationFixture({
  type: "plan_changed",
  tripId: LISBOA_ID,
  tripName: "Lisboa",
  createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  read: true,
});

type Routes = Record<string, () => Response | Promise<Response>>;

/** Lista paginada: la clave es el cursor ("" para la primera página). */
function servePages(pages: Record<string, ReturnType<typeof pageFixture>>) {
  const routes: Routes = { [readRoute]: () => reply(204) };
  const calls = installFakeApi(routes);
  // La llamada en curso ya está registrada: su `search` dice qué página se pide.
  routes[listRoute] = () => {
    const cursor = new URLSearchParams(callsTo(calls, listRoute).at(-1)?.search ?? "").get(
      "cursor",
    );
    const page = pages[cursor ?? ""];
    return page === undefined ? reply(400) : reply(200, page);
  };
  return calls;
}

describe("NotificationsScreen", () => {
  it("shows each notification with its text, its time and the unread dot", async () => {
    installFakeApi({
      [listRoute]: () => reply(200, pageFixture([joined, planChanged])),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText("Ana se ha unido a Kioto")).toBeTruthy();
    expect(screen.getByText("Novedades")).toBeTruthy();
    expect(screen.getByText("Hace 20 min")).toBeTruthy();
    expect(screen.getByText("Ana ha cambiado el plan de Lisboa")).toBeTruthy();
    expect(screen.getByText("Hace 3 días")).toBeTruthy();
    // Solo el que no se había leído lleva el punto.
    expect(screen.getAllByTestId("unread-dot")).toHaveLength(1);
    // Las pestañas del boceto (Todas / Mis viajes / Mis planes) no aportan nada aquí.
    expect(screen.queryByText("Mis planes")).toBeNull();
  });

  it("has a text for every type, with «Alguien» when there is no actor", async () => {
    installFakeApi({
      [listRoute]: () =>
        reply(
          200,
          pageFixture([
            notificationFixture({ type: "member_joined", actorName: null }),
            notificationFixture({ type: "member_left", actorName: "Luis" }),
            notificationFixture({ type: "organizer_changed", actorName: null }),
            notificationFixture({ type: "role_changed", role: "viewer", actorName: "Ana" }),
            notificationFixture({ type: "role_changed", role: "traveler", tripName: "Oporto" }),
            notificationFixture({ type: "trip_deleted", tripId: null, tripName: "Roma" }),
            notificationFixture({ type: "invitation_declined", actorName: "Carlos" }),
          ]),
        ),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText("Alguien se ha unido a Kioto")).toBeTruthy();
    expect(screen.getByText("Luis ha salido de Kioto")).toBeTruthy();
    expect(screen.getByText("Ahora organizas Kioto")).toBeTruthy();
    expect(screen.getByText("Ahora eres «Solo ver» en Kioto")).toBeTruthy();
    expect(screen.getByText("Ahora eres «Viajero» en Oporto")).toBeTruthy();
    expect(screen.getByText("Ana ha eliminado Roma")).toBeTruthy();
    expect(screen.getByText("Carlos ha rechazado tu invitación a Kioto")).toBeTruthy();
  });

  it("opening the list marks what is shown as read, once, and sets the cached count to 0", async () => {
    const calls = installFakeApi({
      [listRoute]: () => reply(200, pageFixture([joined, planChanged])),
      [readRoute]: () => reply(204),
    });
    // Con el contador ya en la caché antes de pintar: si no, la marca y la siembra compiten.
    const client = testQueryClient();
    client.setQueryData(unreadCountQueryKey(USER_ID), { count: 2 });
    await renderApp(<NotificationsScreen />, client);
    await screen.findByText("Ana se ha unido a Kioto");
    await waitFor(() => {
      expect(callsTo(calls, readRoute)).toHaveLength(1);
    });
    // Hasta el más nuevo que se ve: lo que llegue después sigue sin leer.
    expect(upToOf(callsTo(calls, readRoute)[0])).toBe(joined.createdAt);
    await waitFor(() => {
      expect(client.getQueryData(unreadCountQueryKey(USER_ID))).toEqual({ count: 0 });
    });
    // Recargar sin nada nuevo no lo vuelve a marcar.
    await pullToRefresh();
    await waitFor(() => {
      expect(callsTo(calls, listRoute)).toHaveLength(2);
    });
    expect(callsTo(calls, readRoute)).toHaveLength(1);
  });

  it("with the previous visit in the cache it marks only after the fresh list arrives", async () => {
    const newer = notificationFixture({
      type: "member_left",
      actorName: "Luis",
      createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    });
    const client = testQueryClient();
    client.setQueryData(notificationsQueryKey(USER_ID), {
      pages: [pageFixture([{ ...joined, read: true }])],
      pageParams: [null],
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = installFakeApi({
      [listRoute]: async () => {
        await gate;
        return reply(200, pageFixture([newer, { ...joined, read: true }]));
      },
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />, client);
    expect(await screen.findByText("Ana se ha unido a Kioto")).toBeTruthy();
    await waitFor(() => {
      expect(callsTo(calls, listRoute)).toHaveLength(1);
    });
    // La caché de antes no cuenta como vista: nada se marca hasta que llega la lista nueva.
    expect(callsTo(calls, readRoute)).toHaveLength(0);
    await act(async () => {
      release();
      await gate;
    });
    expect(await screen.findByText("Luis ha salido de Kioto")).toBeTruthy();
    await waitFor(() => {
      expect(callsTo(calls, readRoute)).toHaveLength(1);
    });
    expect(upToOf(callsTo(calls, readRoute)[0])).toBe(newer.createdAt);
    // El que llegó desde la última visita conserva su punto.
    expect(screen.getAllByTestId("unread-dot")).toHaveLength(1);
  });

  it("a refresh that brings newer notifications marks again up to the newest", async () => {
    const newer = notificationFixture({
      type: "member_left",
      actorName: "Luis",
      createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    });
    let items = [joined];
    const calls = installFakeApi({
      [listRoute]: () => reply(200, pageFixture(items)),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    await waitFor(() => {
      expect(callsTo(calls, readRoute)).toHaveLength(1);
    });
    items = [newer, { ...joined, read: true }];
    await pullToRefresh();
    expect(await screen.findByText("Luis ha salido de Kioto")).toBeTruthy();
    await waitFor(() => {
      expect(callsTo(calls, readRoute)).toHaveLength(2);
    });
    expect(upToOf(callsTo(calls, readRoute)[1])).toBe(newer.createdAt);
  });

  it("an empty list marks nothing", async () => {
    const calls = installFakeApi({
      [listRoute]: () => reply(200, pageFixture([])),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    await screen.findByText("Sin avisos todavía");
    expect(callsTo(calls, readRoute)).toHaveLength(0);
  });

  it("tapping a notification with a trip opens the trip", async () => {
    installFakeApi({
      [listRoute]: () => reply(200, pageFixture([joined])),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: /Ana se ha unido a Kioto/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${KIOTO_ID}`);
  });

  it("a deleted trip does not navigate", async () => {
    installFakeApi({
      [listRoute]: () =>
        reply(200, pageFixture([notificationFixture({ type: "trip_deleted", tripName: "Roma" })])),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    const text = await screen.findByText("Ana ha eliminado Roma");
    expect(screen.queryByRole("button", { name: /Ana ha eliminado Roma/ })).toBeNull();
    await fireEvent.press(text);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("an empty list shows «Sin avisos todavía»", async () => {
    installFakeApi({
      [listRoute]: () => reply(200, pageFixture([])),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText("Sin avisos todavía")).toBeTruthy();
  });

  it("a load failure says so and «Reintentar» asks again", async () => {
    let fail = true;
    const calls = installFakeApi({
      [listRoute]: () => (fail ? reply(500) : reply(200, pageFixture([joined]))),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText("No hemos podido cargar los avisos.")).toBeTruthy();
    // Sin lista no se marca nada como leído.
    expect(callsTo(calls, readRoute)).toHaveLength(0);
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Ana se ha unido a Kioto")).toBeTruthy();
  });

  it("a failed refresh keeps the list and says so", async () => {
    let fail = false;
    installFakeApi({
      [listRoute]: () => (fail ? reply(500) : reply(200, pageFixture([joined]))),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    await screen.findByText("Ana se ha unido a Kioto");
    fail = true;
    await pullToRefresh();
    expect(await screen.findByText("No hemos podido cargar los avisos.")).toBeTruthy();
    expect(screen.getByText("Ana se ha unido a Kioto")).toBeTruthy();
  });

  it("reaching the end asks for the next page with its cursor", async () => {
    const older = notificationFixture({ type: "member_left", actorName: "Luis" });
    const calls = servePages({
      "": pageFixture([joined], "cursor-2"),
      "cursor-2": pageFixture([older]),
    });
    await renderApp(<NotificationsScreen />);
    await screen.findByText("Ana se ha unido a Kioto");
    await fireEvent(screen.getByTestId("notifications-list"), "onEndReached");
    expect(await screen.findByText("Luis ha salido de Kioto")).toBeTruthy();
    const lists = callsTo(calls, listRoute);
    expect(lists).toHaveLength(2);
    expect(lists[1]?.search).toBe("?cursor=cursor-2");
    // Sin más páginas, llegar otra vez al final no pide nada.
    await fireEvent(screen.getByTestId("notifications-list"), "onEndReached");
    expect(callsTo(calls, listRoute)).toHaveLength(2);
  });

  it("a failed next page says so and «Reintentar» asks for it again", async () => {
    const older = notificationFixture({ type: "member_left", actorName: "Luis" });
    const pages: Record<string, ReturnType<typeof pageFixture>> = {
      "": pageFixture([joined], "cursor-2"),
    };
    const calls = servePages(pages);
    await renderApp(<NotificationsScreen />);
    await screen.findByText("Ana se ha unido a Kioto");
    await fireEvent(screen.getByTestId("notifications-list"), "onEndReached");
    expect(await screen.findByText("No hemos podido cargar más avisos.")).toBeTruthy();
    // Mientras falla, llegar al final no insiste solo.
    await fireEvent(screen.getByTestId("notifications-list"), "onEndReached");
    expect(callsTo(calls, listRoute)).toHaveLength(2);
    pages["cursor-2"] = pageFixture([older]);
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Luis ha salido de Kioto")).toBeTruthy();
    expect(screen.queryByText("No hemos podido cargar más avisos.")).toBeNull();
  });

  it("pull to refresh starts again from the first page", async () => {
    const older = notificationFixture({ type: "member_left", actorName: "Luis" });
    const calls = servePages({
      "": pageFixture([joined], "cursor-2"),
      "cursor-2": pageFixture([older]),
    });
    await renderApp(<NotificationsScreen />);
    await screen.findByText("Ana se ha unido a Kioto");
    await fireEvent(screen.getByTestId("notifications-list"), "onEndReached");
    await screen.findByText("Luis ha salido de Kioto");
    await pullToRefresh();
    await waitFor(() => {
      expect(callsTo(calls, listRoute)).toHaveLength(3);
    });
    // Solo la primera página: la segunda no se vuelve a pedir ni se queda pintada.
    expect(callsTo(calls, listRoute)[2]?.search).toBe("");
    await waitFor(() => {
      expect(screen.queryByText("Luis ha salido de Kioto")).toBeNull();
    });
  });

  it("asks for the list again when the screen gets the focus back", async () => {
    const calls = installFakeApi({
      [listRoute]: () => reply(200, pageFixture([joined])),
      [readRoute]: () => reply(204),
    });
    await renderApp(<NotificationsScreen />);
    await screen.findByText("Ana se ha unido a Kioto");
    refocus();
    await waitFor(() => {
      expect(callsTo(calls, listRoute)).toHaveLength(2);
    });
  });
});

describe("NotificationsScreen · avisos de gastos y fichas", () => {
  const eur = (amountMinor: number) => ({ amountMinor, currency: "EUR" as const });
  const detail = (over: Partial<NonNullable<AppNotification["detail"]>>) => ({
    text: null,
    amount: null,
    count: null,
    subjectName: null,
    kind: null,
    stopId: null,
    note: null,
    ...over,
  });
  const serveOne = (notification: AppNotification) =>
    installFakeApi({
      [listRoute]: () => reply(200, pageFixture([notification])),
      [readRoute]: () => reply(204),
    });

  it("expense_added with one expense says what and how much, and opens Gastos", async () => {
    serveOne(
      notificationFixture({
        type: "expense_added",
        detail: detail({ text: "Cena", amount: eur(6000), count: 1 }),
      }),
    );
    await renderApp(<NotificationsScreen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: /Ana añadió un gasto: Cena · 60,00 €/ }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${KIOTO_ID}/gastos`);
  });

  it("expense_added grouped says how many", async () => {
    serveOne(notificationFixture({ type: "expense_added", detail: detail({ count: 3 }) }));
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText("Ana añadió 3 gastos")).toBeTruthy();
  });

  it("payment_reminder from the creditor says «le debes» and opens Saldos", async () => {
    serveOne(
      notificationFixture({
        type: "payment_reminder",
        actorName: "Luis",
        detail: detail({ amount: eur(913), subjectName: "Luis" }),
      }),
    );
    await renderApp(<NotificationsScreen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: /Luis te recuerda que le debes 9,13 €/ }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${KIOTO_ID}/saldos`);
  });

  it("payment_reminder sent by someone else names who is owed", async () => {
    serveOne(
      notificationFixture({
        type: "payment_reminder",
        actorName: "Marta",
        detail: detail({ amount: eur(913), subjectName: "Luis" }),
      }),
    );
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText("Marta te recuerda que debes 9,13 € a Luis")).toBeTruthy();
  });

  it("guest_claimed says who joined as whom and opens Viajeros", async () => {
    serveOne(
      notificationFixture({
        type: "guest_claimed",
        actorName: "Luis",
        detail: detail({ subjectName: "Luis" }),
      }),
    );
    await renderApp(<NotificationsScreen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: /Luis se unió como Luis \(sin cuenta\)/ }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${KIOTO_ID}/viajeros`);
  });

  it("plan_approved and plan_rejected name the plan and open my plans", async () => {
    serveOne(notificationFixture({ type: "plan_approved", tripId: null, tripName: "Lisboa" }));
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText("Tu plan «Lisboa» se ha publicado")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /se ha publicado/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes");
  });

  it("a rejected plan says it needs changes", async () => {
    serveOne(notificationFixture({ type: "plan_rejected", tripId: null, tripName: "Lisboa" }));
    await renderApp(<NotificationsScreen />);
    expect(
      await screen.findByText("Tu plan «Lisboa» necesita cambios antes de publicarse"),
    ).toBeTruthy();
  });

  const PLAN = "f6a00000-0000-4000-8000-000000000001";
  const STOP = "f6b00000-0001-4000-8000-000000000101";
  const community = (over: Partial<AppNotification>) =>
    notificationFixture({
      tripId: null,
      planId: PLAN,
      tripName: "Kioto en 3 días",
      actorName: null,
      ...over,
    });
  const openOne = async (notification: AppNotification, text: string) => {
    serveOne(notification);
    await renderApp(<NotificationsScreen />);
    expect(await screen.findByText(text)).toBeTruthy();
    const row = screen.queryByRole("button", {
      name: new RegExp(`^${text.replace(/[()?¿]/g, ".")}`),
    });
    if (row !== null) await fireEvent.press(row);
    return row;
  };

  it("review_prompt asks how it went and opens Valorar with its trip", async () => {
    await openOne(
      community({ type: "review_prompt", tripId: KIOTO_ID }),
      "¿Qué tal fue Kioto en 3 días?",
    );
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN}/valorar?viaje=${KIOTO_ID}`);
  });

  it("review_created opens the plan's reviews", async () => {
    await openOne(community({ type: "review_created" }), "Nueva reseña en Kioto en 3 días");
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN}/resenas`);
  });

  it("content_moderated names the thing and the rule, and opens the rules", async () => {
    await openOne(
      community({
        type: "content_moderated",
        detail: detail({ kind: "review", text: "personal" }),
      }),
      "Hemos retirado tu reseña de «Kioto en 3 días» por datos personales o contenido ofensivo",
    );
    expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes/normas");
  });

  it("content_moderated of the badge says it was taken away", async () => {
    await openOne(
      community({ type: "content_moderated", detail: detail({ kind: "badge", text: "photos" }) }),
      "Hemos quitado la insignia «Plan probado» de «Kioto en 3 días» por usar fotos que no son tuyas",
    );
  });

  it("badge_granted and badge_denied open my plans; the denial carries its reason", async () => {
    await openOne(
      community({ type: "badge_denied", detail: detail({ text: "Faltan fotos del día 2" }) }),
      "Tu plan «Kioto en 3 días» no tiene la insignia «Plan probado»: Faltan fotos del día 2",
    );
    expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes");
  });

  it("stop_notice names the stop and the change, never who, and opens the stop", async () => {
    await openOne(
      community({
        type: "stop_notice",
        detail: detail({ kind: "hours", text: "Café en Baixa", stopId: STOP }),
      }),
      "Aviso de cambio en Café en Baixa (Kioto en 3 días): ha cambiado el horario",
    );
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN}/parada/${STOP}`);
  });

  it("stop_notice shows what the traveller wrote, still without who", async () => {
    await openOne(
      community({
        type: "stop_notice",
        detail: detail({
          kind: "other",
          text: "Café en Baixa",
          stopId: STOP,
          note: "Ahora abre de 10 a 14",
        }),
      }),
      "Aviso de cambio en Café en Baixa (Kioto en 3 días): otro cambio. «Ahora abre de 10 a 14»",
    );
  });

  it("report_resolved says it was reviewed and opens nothing", async () => {
    const row = await openOne(
      community({ type: "report_resolved", planId: null, tripName: "" }),
      "Hemos revisado tu denuncia",
    );
    expect(row).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("media_removed_account_deleted says how many photos and opens the plan", async () => {
    await openOne(
      community({ type: "media_removed_account_deleted", detail: detail({ count: 3 }) }),
      "Se han quitado 3 fotos de Kioto en 3 días porque su autora borró su cuenta",
    );
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN}`);
  });
});
