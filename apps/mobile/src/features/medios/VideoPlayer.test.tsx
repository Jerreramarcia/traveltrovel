import { fireEvent, render, screen } from "@testing-library/react-native";
import { useVideoPlayer } from "expo-video";
import "../../lib/i18n";
import { VideoPlayer } from "./VideoPlayer";

const mockPlayers: { pause: () => void }[] = [];
const mockFocus: { blur: (() => void) | undefined } = { blur: undefined };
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
// `useFocusEffect` que deja a mano el «salir de la pantalla» (el limpiador del efecto).
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(() => {
      const cleanup = effect();
      mockFocus.blur = cleanup;
      return cleanup;
    }, [effect]);
  },
}));

const source = { uri: "http://api.test/video" };
const poster = { uri: "http://api.test/portada" };

describe("VideoPlayer", () => {
  it("shows the cover with the play button and does not mount the video until pressed", async () => {
    await render(<VideoPlayer id="v1" testID="v" uri={source.uri} poster={poster} />);
    expect(screen.getByTestId("v-poster").props.source).toEqual(poster);
    expect(screen.getByRole("button", { name: "Reproducir vídeo" })).toBeTruthy();
    expect(screen.queryByTestId("v")).toBeNull();
  });

  it("plays the video with the controls of the system when pressed", async () => {
    await render(<VideoPlayer id="v1" testID="v" uri={source.uri} poster={poster} />);
    await fireEvent.press(screen.getByRole("button", { name: "Reproducir vídeo" }));
    const view = screen.getByTestId("v");
    expect(view.props.nativeControls).toBe(true);
    expect(screen.queryByRole("button", { name: "Reproducir vídeo" })).toBeNull();
  });

  it("works without a cover (only the gradient)", async () => {
    await render(<VideoPlayer id="v1" testID="v" uri={source.uri} poster={null} />);
    expect(screen.queryByTestId("v-poster")).toBeNull();
    expect(screen.getByRole("button", { name: "Reproducir vídeo" })).toBeTruthy();
  });

  it("sends the headers it is given", async () => {
    await render(
      <VideoPlayer
        id="v1"
        testID="v"
        uri={source.uri}
        headers={{ Authorization: "Bearer x" }}
        poster={poster}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Reproducir vídeo" }));
    expect(useVideoPlayer).toHaveBeenCalledWith(
      { uri: source.uri, headers: { Authorization: "Bearer x" } },
      expect.any(Function),
    );
  });

  it("pauses when it stops being the medium on view (active=false)", async () => {
    const view = await render(<VideoPlayer id="v1" testID="v" uri={source.uri} poster={poster} />);
    await fireEvent.press(screen.getByRole("button", { name: "Reproducir vídeo" }));
    const player = mockPlayers.at(-1) as { pause: () => void };
    const pause = jest.spyOn(player, "pause");
    await view.rerender(
      <VideoPlayer id="v1" testID="v" uri={source.uri} poster={poster} active={false} />,
    );
    expect(pause).toHaveBeenCalled();
  });

  it("pauses when the screen loses the focus", async () => {
    await render(<VideoPlayer id="v1" testID="v" uri={source.uri} poster={poster} />);
    await fireEvent.press(screen.getByRole("button", { name: "Reproducir vídeo" }));
    const player = mockPlayers.at(-1) as { pause: () => void };
    const pause = jest.spyOn(player, "pause");
    mockFocus.blur?.();
    expect(pause).toHaveBeenCalled();
  });
});
