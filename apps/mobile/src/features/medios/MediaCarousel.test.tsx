import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import "../../lib/i18n";
import { MediaCarousel } from "./MediaCarousel";
import { type MediaItem, MediaTile } from "./MediaTile";

const media: MediaItem[] = [
  { id: "m1", kind: "photo", source: { uri: "http://api.test/1" } },
  { id: "m2", kind: "video", source: { uri: "http://api.test/2" }, durationSeconds: 24 },
  { id: "m3", kind: "photo", source: { uri: "http://api.test/3" } },
];

describe("MediaCarousel", () => {
  it("shows «1 / 3», the video duration and opens the pressed medium", async () => {
    const onOpen = jest.fn();
    await render(<MediaCarousel media={media} height={168} onOpen={onOpen} />);
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(screen.getByText("0:24")).toBeTruthy();
    expect(screen.getAllByLabelText("Foto")).toHaveLength(2);
    await fireEvent.press(screen.getByLabelText("Vídeo"));
    expect(onOpen).toHaveBeenCalledWith(media[1], 1);
  });

  it("follows the swipe: «2 / 3» after paging", async () => {
    await render(<MediaCarousel media={media} height={168} onOpen={jest.fn()} testID="c" />);
    await fireEvent(screen.getByTestId("c"), "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: Dimensions.get("window").width, y: 0 } },
    });
    expect(screen.getByText("2 / 3")).toBeTruthy();
  });

  it("with a single medium it has no counter", async () => {
    await render(<MediaCarousel media={[media[0] as MediaItem]} height={168} onOpen={jest.fn()} />);
    expect(screen.queryByText(/ \/ /)).toBeNull();
  });
});

describe("sin nada que abrir", () => {
  it("el carrusel pinta imágenes, no botones apagados", async () => {
    await render(<MediaCarousel media={media} height={168} />);
    for (const one of screen.getAllByRole("image")) {
      expect(one.props["accessibilityState"]).toBeUndefined();
      expect(one.props["onClick"]).toBeUndefined();
    }
    expect(screen.getAllByRole("image")).toHaveLength(3);
  });

  it("y un cuadro suelto, lo mismo", async () => {
    await render(<MediaTile item={media[0] as MediaItem} />);
    const tile = screen.getByRole("image", { name: "Foto" });
    expect(tile.props["accessibilityState"]).toBeUndefined();
    expect(tile.props["onClick"]).toBeUndefined();
  });
});
