import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import "../../lib/i18n";
import { MediaCarousel } from "./MediaCarousel";
import type { MediaItem } from "./MediaTile";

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
