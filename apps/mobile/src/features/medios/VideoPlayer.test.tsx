import { fireEvent, render, screen } from "@testing-library/react-native";
import { useVideoPlayer } from "expo-video";
import "../../lib/i18n";
import { VideoPlayer } from "./VideoPlayer";

jest.mock("expo-video", () => {
  const actual = jest.requireActual<typeof import("expo-video")>("expo-video");
  return { ...actual, useVideoPlayer: jest.fn(actual.useVideoPlayer) };
});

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
});
