import { fireEvent } from "@testing-library/react-native";
import { Stack, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { Pressable, Text } from "react-native";
import "../lib/i18n";
import { useConfirmDiscard, type DiscardKind } from "./useConfirmDiscard";

// El hook con el navegador de verdad: una pila con la lista y, encima, un editor de mentira.

function Button({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress}>
      <Text>{name}</Text>
    </Pressable>
  );
}

function List() {
  const router = useRouter();
  return (
    <Button
      name="abrir"
      onPress={() => {
        router.push("/editor");
      }}
    />
  );
}

async function open(dirty: boolean, kind: DiscardKind = "stop") {
  function Editor() {
    const router = useRouter();
    const { dialog, allowLeave } = useConfirmDiscard(dirty, kind);
    return (
      <>
        <Text>editor</Text>
        <Button
          name="volver"
          onPress={() => {
            router.back();
          }}
        />
        <Button
          name="guardar"
          onPress={() => {
            allowLeave();
            router.back();
          }}
        />
        {dialog}
      </>
    );
  }
  await renderRouter(
    { _layout: () => <Stack />, index: List, editor: Editor },
    { initialUrl: "/" },
  );
  await press("abrir");
  expect(await screen.findByText("editor")).toBeTruthy();
}

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

// El navegador avisa si se le deja salir mientras sigue creyendo que hay cambios.
const warn = jest.spyOn(console, "warn");

beforeEach(() => {
  warn.mockClear();
});

afterEach(() => {
  expect(warn).not.toHaveBeenCalled();
});

describe("useConfirmDiscard", () => {
  it("sin cambios, volver sale sin diálogo", async () => {
    await open(false);
    await press("volver");
    expect(screen).toHavePathname("/");
    expect(screen.queryByText("Seguir editando")).toBeNull();
  });

  it.each([
    ["stop", "¿Descartar los cambios de la parada?", "Perderás los cambios de esta parada."],
    ["blur", "¿Descartar el difuminado?", "Perderás los trazos que has hecho."],
    ["memory", "¿Descartar el recuerdo?", "Perderás la nota y las fotos elegidas."],
    ["pick", "¿Descartar la selección?", "Perderás las fotos elegidas."],
  ] as const)("con cambios, volver saca el diálogo de %s", async (kind, title, body) => {
    await open(true, kind);
    await press("volver");
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText(body)).toBeTruthy();
    expect(screen).toHavePathname("/editor");
  });

  it("«Seguir editando» cierra el diálogo sin navegar, y volver lo saca otra vez", async () => {
    await open(true);
    await press("volver");
    await press("Seguir editando");
    expect(screen.queryByText("Seguir editando")).toBeNull();
    expect(screen).toHavePathname("/editor");
    await press("volver");
    expect(screen.getByText("Seguir editando")).toBeTruthy();
  });

  it("«Descartar» completa la salida", async () => {
    await open(true);
    await press("volver");
    await press("Descartar");
    expect(screen).toHavePathname("/");
  });

  it("allowLeave deja salir en el mismo gesto, sin diálogo", async () => {
    await open(true);
    await press("guardar");
    expect(screen).toHavePathname("/");
    expect(screen.queryByText("Seguir editando")).toBeNull();
  });
});
