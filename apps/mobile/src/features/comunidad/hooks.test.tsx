import { act, renderHook, waitFor } from "@testing-library/react-native";
import { installFakeApi, reply } from "../../lib/testing";
import { planKey } from "../planes";
import {
  useCreateReview,
  useCreatorPage,
  useDeleteReview,
  useModerate,
  useModerationQueue,
  usePublicList,
  useReport,
  useReview,
  useReviews,
  useStopNotice,
  useToggleHiddenCreator,
} from "./hooks";
import {
  CREATOR_ID,
  creatorFixture,
  LIST_ID,
  moderationItemFixture,
  PLAN_ID,
  publicListFixture,
  reviewFixture,
  reviewListFixture,
  setSession,
  testClient,
  TRIP_ID,
  USER_ID,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const REVIEWS = `GET /v1/planes/${PLAN_ID}/resenas`;

describe("useReviews", () => {
  it("pide las reseñas con su filtro, sin sesión, y junta las páginas", async () => {
    await setSession(false);
    const calls = installFakeApi({
      [REVIEWS]: () => reply(200, reviewListFixture([reviewFixture(1)])),
    });
    const { wrapper } = testClient();
    const { result } = await renderHook(() => useReviews(PLAN_ID, "photos"), { wrapper });
    await waitFor(() => {
      expect(result.current.reviews).toHaveLength(1);
    });
    expect(result.current.summary?.count).toBe(1);
    expect(result.current.permission?.reason).toBe("not_traveled");
    expect(calls[0]?.search).toContain("filter=photos");
    expect(calls[0]?.auth).toBeNull();
  });
});

describe("useReview", () => {
  it("si una página falla deja de buscar, lo dice y reintentar la pide una vez", async () => {
    await setSession(false);
    let served = 0;
    const calls = installFakeApi({
      [REVIEWS]: () =>
        served++ === 0
          ? reply(200, reviewListFixture([reviewFixture(1)], { nextCursor: "c2" }))
          : reply(500, { error: { code: "INTERNAL", message: "", details: null } }),
    });
    const pages = () => calls.filter((call) => call.search.includes("cursor=c2"));
    const { wrapper } = testClient();
    const { result } = await renderHook(() => useReview(PLAN_ID, "otra"), { wrapper });
    await waitFor(() => {
      expect(result.current.failed).toBe(true);
    });
    expect(result.current.searching).toBe(false);
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    });
    expect(pages()).toHaveLength(1);
    await act(async () => {
      result.current.retry();
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    });
    expect(pages()).toHaveLength(2);
    expect(result.current.failed).toBe(true);
  });
});

describe("useCreateReview y useDeleteReview", () => {
  it("publicar manda el viaje y lo de la reseña, y vuelve a pedir reseñas, ficha y tarjetas", async () => {
    await setSession(true);
    const calls = installFakeApi({
      [`POST /v1/planes/${PLAN_ID}/resenas`]: () =>
        reply(201, reviewFixture(9, { mine: true, stars: 4 })),
      [`DELETE /v1/resenas/${reviewFixture(9).id}`]: () => reply(204),
    });
    const { client, wrapper } = testClient();
    const reviews = ["comunidad", USER_ID, "resenas", PLAN_ID, "all"];
    const plan = planKey(USER_ID, PLAN_ID);
    const list = ["planes", USER_ID, "lista", {}];
    for (const key of [reviews, plan, list]) client.setQueryData(key, { stale: false });
    const { result } = await renderHook(
      () => ({ create: useCreateReview(PLAN_ID), remove: useDeleteReview() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.create).toBeDefined();
    });
    const input = { tripId: TRIP_ID, stars: 4, tags: [], text: null, media: [] };
    await act(async () => {
      await result.current.create.mutateAsync(input);
    });
    expect(calls.find((call) => call.key.startsWith("POST"))?.body).toEqual(input);
    for (const key of [reviews, plan, list]) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
    await act(async () => {
      await result.current.remove.mutateAsync({ reviewId: reviewFixture(9).id, planId: PLAN_ID });
    });
    expect(calls.map((call) => call.key)).toContain(`DELETE /v1/resenas/${reviewFixture(9).id}`);
  });
});

describe("useToggleHiddenCreator", () => {
  it("ocultar y volver a ver llaman a su ruta e invalidan Descubrir y las reseñas", async () => {
    await setSession(true);
    const path = `/v1/creadores-ocultos/${CREATOR_ID}`;
    const calls = installFakeApi({
      [`PUT ${path}`]: () => reply(204),
      [`DELETE ${path}`]: () => reply(204),
    });
    const { client, wrapper } = testClient();
    const discover = ["planes", USER_ID, "lista", {}];
    client.setQueryData(discover, { pages: [] });
    const { result } = await renderHook(() => useToggleHiddenCreator(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ profileId: CREATOR_ID, hidden: true });
    });
    expect(client.getQueryState(discover)?.isInvalidated).toBe(true);
    await act(async () => {
      await result.current.mutateAsync({ profileId: CREATOR_ID, hidden: false });
    });
    expect(calls.map((call) => call.key)).toEqual([`PUT ${path}`, `DELETE ${path}`]);
  });
});

describe("useCreatorPage", () => {
  it.each([
    [{ profileId: CREATOR_ID }, `GET /v1/creadores/${CREATOR_ID}`],
    [{ username: "lucia.viaja" }, "GET /v1/perfil/lucia.viaja"],
  ])("con %j pide %s", async (ref, key) => {
    await setSession(false);
    const calls = installFakeApi({ [key]: () => reply(200, creatorFixture()) });
    const { wrapper } = testClient();
    const { result } = await renderHook(() => useCreatorPage(ref), { wrapper });
    await waitFor(() => {
      expect(result.current.data?.name).toBe("Lucía F.");
    });
    expect(calls.map((call) => call.key)).toEqual([key]);
  });
});

describe("usePublicList", () => {
  it("se lee sin sesión", async () => {
    await setSession(false);
    installFakeApi({ [`GET /v1/listas/${LIST_ID}`]: () => reply(200, publicListFixture()) });
    const { wrapper } = testClient();
    const { result } = await renderHook(() => usePublicList(LIST_ID), { wrapper });
    await waitFor(() => {
      expect(result.current.data?.name).toBe("Roma en tres cafés");
    });
  });
});

describe("useReport y useStopNotice", () => {
  it("mandan la denuncia y el aviso de cambio tal cual", async () => {
    await setSession(true);
    const report = {
      targetType: "review" as const,
      targetId: reviewFixture(1).id,
      reason: "spam" as const,
    };
    const stop = "f6b00000-0001-4000-8000-000000000101";
    const calls = installFakeApi({
      "POST /v1/denuncias": () =>
        reply(201, {
          id: CREATOR_ID,
          ...report,
          planId: null,
          text: null,
          createdAt: "2026-10-21T10:00:00.000Z",
        }),
      [`POST /v1/planes/${PLAN_ID}/paradas/${stop}/aviso`]: () =>
        reply(201, {
          id: CREATOR_ID,
          planId: PLAN_ID,
          stopId: stop,
          kind: "closed",
          text: null,
          createdAt: "2026-10-21T10:00:00.000Z",
        }),
    });
    const { wrapper } = testClient();
    const { result } = await renderHook(() => ({ report: useReport(), notice: useStopNotice() }), {
      wrapper,
    });
    await act(async () => {
      await result.current.report.mutateAsync(report);
      await result.current.notice.mutateAsync({ planId: PLAN_ID, stopId: stop, kind: "closed" });
    });
    expect(calls.map((call) => call.body)).toEqual([report, { kind: "closed" }]);
  });
});

describe("useModerationQueue y useModerate", () => {
  it("lista la bandeja y decidir la vuelve a pedir", async () => {
    await setSession(true);
    const item = moderationItemFixture();
    const calls = installFakeApi({
      "GET /v1/revision/denuncias": () => reply(200, { items: [item], nextCursor: null }),
      [`POST /v1/revision/denuncias/${encodeURIComponent(item.targetKey)}`]: () => reply(204),
    });
    const { wrapper } = testClient();
    const { result } = await renderHook(
      () => ({ queue: useModerationQueue(), moderate: useModerate() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.queue.items).toEqual([item]);
    });
    await act(async () => {
      await result.current.moderate.mutateAsync({
        targetKey: item.targetKey,
        action: "hide",
        reason: "own",
      });
    });
    await waitFor(() => {
      expect(calls.filter((call) => call.key === "GET /v1/revision/denuncias")).toHaveLength(2);
    });
    expect(calls.find((call) => call.key.startsWith("POST"))?.body).toEqual({
      action: "hide",
      reason: "own",
    });
  });
});
