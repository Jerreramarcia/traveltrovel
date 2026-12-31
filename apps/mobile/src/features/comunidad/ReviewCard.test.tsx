import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { ReviewCard } from "./ReviewCard";
import { renderApp, reviewFixture, reviewId } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const actions = () => ({
  onOpenPhoto: jest.fn(),
  onReport: jest.fn(),
  onHide: jest.fn(),
  onEdit: jest.fn(),
  onDelete: jest.fn(),
  onOpenAuthor: jest.fn(),
});

describe("ReviewCard", () => {
  it("paints the initial, the name, the month of the trip, the stars, the tags, the text and «editada»", async () => {
    await renderApp(
      <ReviewCard
        review={reviewFixture(1, {
          tags: ["exact_times", "unrealistic"],
          edited: true,
          tripMonth: "2026-09",
          stars: 4,
        })}
        {...actions()}
      />,
    );
    expect(screen.getByText("A")).toBeTruthy();
    expect(screen.getByText("Ana G.")).toBeTruthy();
    expect(screen.getByText("sep 2026 · viajó con este plan")).toBeTruthy();
    expect(screen.getByLabelText("4 estrellas, Muy bueno")).toBeTruthy();
    expect(screen.getByText("Horarios exactos")).toBeTruthy();
    expect(screen.getByText("Poco realista")).toBeTruthy();
    expect(screen.getByText("Los horarios están clavados.")).toBeTruthy();
    expect(screen.getByText("editada")).toBeTruthy();
  });

  it("each photo opens the viewer", async () => {
    const handlers = actions();
    await renderApp(
      <ReviewCard
        review={reviewFixture(1, {
          media: [
            { id: reviewId(50), width: 800, height: 600 },
            { id: reviewId(51), width: 800, height: 600 },
          ],
        })}
        {...handlers}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Foto 2 de la reseña de Ana G." }));
    expect(handlers.onOpenPhoto).toHaveBeenCalledWith(reviewId(51));
  });

  it("someone else's: report and stop seeing; mine: edit and delete", async () => {
    const theirs = actions();
    const view = await renderApp(<ReviewCard review={reviewFixture(1)} {...theirs} />);
    await fireEvent.press(
      screen.getByRole("button", { name: "Más opciones de la reseña de Ana G." }),
    );
    await fireEvent.press(screen.getByRole("menuitem", { name: "Dejar de ver a Ana G." }));
    expect(theirs.onHide).toHaveBeenCalled();
    await view.unmount();

    const mine = actions();
    await renderApp(<ReviewCard review={reviewFixture(2, { mine: true })} {...mine} />);
    await fireEvent.press(
      screen.getByRole("button", { name: "Más opciones de la reseña de Ana G." }),
    );
    expect(screen.queryByRole("menuitem", { name: "Denunciar reseña" })).toBeNull();
    await fireEvent.press(screen.getByRole("menuitem", { name: "Borrar" }));
    expect(mine.onDelete).toHaveBeenCalled();
  });

  it("the author opens their creator page (spec §2.3.4)", async () => {
    const handlers = actions();
    await renderApp(<ReviewCard review={reviewFixture(1)} {...handlers} />);
    await fireEvent.press(screen.getByRole("button", { name: "Ver el perfil de Ana G." }));
    expect(handlers.onOpenAuthor).toHaveBeenCalled();
  });

  it("without the author's page (deleted account) there is no «Dejar de ver»", async () => {
    await renderApp(
      <ReviewCard
        review={reviewFixture(1, { author: { name: "Cuenta borrada", profileLink: null } })}
        {...actions()}
      />,
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Más opciones de la reseña de Cuenta borrada" }),
    );
    expect(screen.getByRole("menuitem", { name: "Denunciar reseña" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /Dejar de ver/ })).toBeNull();
    // Ni enlace a una página que no hay.
    expect(screen.queryByRole("button", { name: /Ver el perfil de/ })).toBeNull();
  });
});
