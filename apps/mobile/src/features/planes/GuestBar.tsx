import { TabBar } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

/**
 * Barra de quien explora sin cuenta: solo Descubrir y «Entrar». Es la misma cápsula de las
 * pestañas, con dos entradas. `selected` marca Descubrir (la pantalla en la que se está).
 */
export function GuestBar({ selected, bottomInset }: { selected: boolean; bottomInset: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const routes = [
    { key: "descubrir", name: "descubrir" },
    { key: "entrar", name: "entrar" },
  ];
  return (
    <TabBar
      state={{ index: selected ? 0 : -1, routes }}
      descriptors={{
        descubrir: { options: { title: t("planes.guest.discover") } },
        entrar: { options: { title: t("planes.guest.enter") } },
      }}
      emitter={{ emit: () => ({ defaultPrevented: false }) }}
      navigateToTab={(key) => {
        router.push(key === "entrar" ? "/entrar" : "/descubrir");
      }}
      icons={{ descubrir: "compass", entrar: "user" }}
      bottomInset={bottomInset}
    />
  );
}
