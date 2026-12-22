import { type ReactElement } from "react";
import { RefreshControl, type RefreshControlProps } from "react-native";
import { AppRefreshControl } from "./AppRefreshControl";

describe("AppRefreshControl", () => {
  it("passes on the style that ScrollView gives it (web and Android wrap the scroll in it)", () => {
    // ScrollView, en Android y en react-native-web, clona el control con su estilo y le mete
    // dentro el scroll. Si el estilo no llega al RefreshControl, el contenido se queda sin alto.
    const onRefresh = jest.fn();
    const element = AppRefreshControl({
      refreshing: false,
      onRefresh,
      style: { flex: 1 },
    }) as ReactElement<RefreshControlProps>;
    expect(element.type).toBe(RefreshControl);
    expect(element.props.style).toEqual({ flex: 1 });
    expect(element.props.onRefresh).toBe(onRefresh);
  });
});
