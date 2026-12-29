import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import "../../lib/i18n";
import { TimelineHeader } from "./TimelineHeader";
import { tripFixture } from "./testing";

const header = (mediaCount: { photos: number; videos: number } | null) => (
  <TimelineHeader
    trip={tripFixture()}
    day={1}
    cover={null}
    mediaCount={mediaCount}
    travelerCount={4}
    onBack={jest.fn()}
    onAdd={jest.fn()}
    onOpenAlbum={jest.fn()}
    onOpenDiary={jest.fn()}
    onOpenDetails={jest.fn()}
    onSelectDay={jest.fn()}
  />
);

/** Alto de la zona táctil de un enlace: el alto de línea de su texto más el `hitSlop` vertical. */
function target(name: string, text: string) {
  const { hitSlop } = screen.getByRole("link", { name }).props as {
    hitSlop: { top: number; bottom: number };
  };
  const { lineHeight } = StyleSheet.flatten(screen.getByText(text).props.style) as {
    lineHeight: number;
  };
  return lineHeight + hitSlop.top + hitSlop.bottom;
}

describe("TimelineHeader", () => {
  it("the title and the links over the photo have a touch target of at least 44", async () => {
    await render(header({ photos: 34, videos: 0 }));
    expect(target("Kioto", "Kioto")).toBeGreaterThanOrEqual(44);
    expect(target("34 fotos", "34 fotos")).toBeGreaterThanOrEqual(44);
    expect(target("Diario", "Diario")).toBeGreaterThanOrEqual(44);
  });

  it("says «N fotos» with only photos, «N vídeos» with only videos and «N fotos y vídeos» with both", async () => {
    const view = await render(header({ photos: 1, videos: 0 }));
    expect(screen.getByRole("link", { name: "1 foto" })).toBeTruthy();
    await view.rerender(header({ photos: 0, videos: 2 }));
    expect(screen.getByRole("link", { name: "2 vídeos" })).toBeTruthy();
    await view.rerender(header({ photos: 30, videos: 4 }));
    expect(screen.getByRole("link", { name: "34 fotos y vídeos" })).toBeTruthy();
    await view.rerender(header(null));
    expect(screen.getByRole("link", { name: "Fotos" })).toBeTruthy();
  });

  it("the title, photos and diary links carry the ids the Maestro flows tap", async () => {
    await render(header({ photos: 3, videos: 0 }));
    expect(screen.getByTestId("timeline-title")).toBeTruthy();
    expect(screen.getByTestId("timeline-photos")).toBeTruthy();
    expect(screen.getByTestId("timeline-diary")).toBeTruthy();
  });
});
