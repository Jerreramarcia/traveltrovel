import { fireEvent, render, screen } from "@testing-library/react-native";
import { FlatList } from "react-native";
import "../../lib/i18n";
import { MediaViewer, type ViewerMedia } from "./MediaViewer";

const mockPlayers: { pause: () => void }[] = [];
jest.mock("expo-video", () => {
  const actual = jest.requireActual<typeof import("expo-video")>("expo-video");
  return {
    ...actual,
    useVideoPlayer: jest.fn((...args: Parameters<typeof actual.useVideoPlayer>) => {
      const player = actual.useVideoPlayer(...args);
      mockPlayers.push(player);
      return player;
    }),
  };
});
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(() => effect(), [effect]);
  },
}));

const photo = (id: string): ViewerMedia => ({
  id,
  kind: "photo",
  source: null,
  image: { uri: `http://api.test/${id}` },
});
const video: ViewerMedia = {
  id: "v",
  kind: "video",
  source: null,
  image: null,
  video: { uri: "http://api.test/v", poster: { uri: "http://api.test/vp" } },
};

function viewer(media: ViewerMedia[], start: number) {
  return (
    <MediaViewer
      media={media}
      start={start}
      onClose={jest.fn()}
      position={(i) => `pos ${String(i + 1)}`}
      title={() => undefined}
      byline={() => "autor"}
    />
  );
}

describe("MediaViewer", () => {
  it("goes back to the opened medium with the measured width when it differs from the window's", async () => {
    const scroll = jest.spyOn(FlatList.prototype, "scrollToOffset");
    await render(viewer([photo("a"), photo("b"), photo("c")], 2));
    await fireEvent(screen.getByTestId("media-pager"), "layout", {
      nativeEvent: { layout: { width: 300, height: 600 } },
    });
    expect(scroll).toHaveBeenLastCalledWith({ offset: 600, animated: false });
    expect(screen.getByText("pos 3")).toBeTruthy();
    scroll.mockRestore();
  });

  it("pauses a playing video when another medium is shown", async () => {
    await render(viewer([photo("a"), video], 1));
    await fireEvent.press(screen.getByRole("button", { name: "Reproducir vídeo" }));
    const pause = jest.spyOn(mockPlayers.at(-1) as { pause: () => void }, "pause");
    await fireEvent(screen.getByTestId("media-pager"), "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: 0, y: 0 } },
    });
    expect(screen.getByText("pos 1")).toBeTruthy();
    expect(pause).toHaveBeenCalled();
  });
});
