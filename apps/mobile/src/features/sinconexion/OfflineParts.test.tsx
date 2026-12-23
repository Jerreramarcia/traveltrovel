import NetInfo from "@react-native-community/netinfo";
import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../lib/i18n";
import { getNetwork } from "./network";
import { OnlineOnlyCard, retryNetwork, SavedRow } from "./OfflineParts";
import { setNetwork } from "./testing";

describe("piezas sin conexión (boceto SinConexion)", () => {
  it("una fila guardada dice su hora, su nombre y «Guardado»", async () => {
    await render(<SavedRow time="08:30" title="Desayuno en Nishiki" />);
    expect(screen.getByText("08:30")).toBeTruthy();
    expect(screen.getByText("Desayuno en Nishiki")).toBeTruthy();
    expect(screen.getByText("Guardado")).toBeTruthy();
    expect(screen.getByLabelText("08:30, Desayuno en Nishiki, Guardado")).toBeTruthy();
  });

  it("la tarjeta «Con conexión» dice qué necesita red y deja sitio a más líneas", async () => {
    await render(
      <OnlineOnlyCard>
        <Text>Otra cosa con red</Text>
      </OnlineOnlyCard>,
    );
    expect(screen.getByText("Con conexión")).toBeTruthy();
    expect(screen.getByText("El mapa en directo y las rutas a pie.")).toBeTruthy();
    expect(screen.getByText("Otra cosa con red")).toBeTruthy();
  });

  it("«Reintentar» vuelve a mirar la red", async () => {
    await setNetwork({ online: false });
    expect(getNetwork().online).toBe(false);
    jest.mocked(NetInfo.refresh).mockResolvedValueOnce({
      isConnected: true,
      isInternetReachable: true,
      type: "wifi",
    } as never);
    await act(async () => {
      await retryNetwork();
    });
    expect(NetInfo.refresh).toHaveBeenCalled();
    expect(getNetwork().online).toBe(true);
  });
});
