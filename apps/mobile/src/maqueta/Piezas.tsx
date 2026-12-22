import {
  Banner,
  Button,
  Card,
  colors,
  LargeTitle,
  ListRow,
  ListSection,
  ScreenHeader,
  SegmentedTabs,
  spacing,
  StateView,
  StatusBadge,
  TabBar,
  Text,
  TextField,
  TripCard,
} from "@app/ui";
import { useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

// Pantalla de prueba de las piezas de @app/ui. `?vista=` elige una composición que imita un
// boceto (filas = 27 Ajustes, campos = 24 Entrar, estado = 54 Éxito, cabecera = 44 Ficha, viajes = 16 Mis viajes,
// dias = 2 Timeline, barra = barra inferior de 16/26) y sin
// ella se ven todas las variantes. Se borra en la tarea 10.
const noop = () => {};

function Filas() {
  return (
    <>
      <ScreenHeader title="Ajustes" backLabel="Volver" onBack={noop} />
      <LargeTitle title="Ajustes" />
      <ListSection title="CUENTA">
        <ListRow icon="user" label="Editar perfil" trailing="chevron" onPress={noop} />
        <ListRow
          icon="mail"
          label="Correo y contraseña"
          value="juanma@correo.com"
          trailing="chevron"
          onPress={noop}
        />
        <ListRow
          icon="link"
          label="Cuentas conectadas"
          value="Google"
          trailing="chevron"
          onPress={noop}
        />
      </ListSection>
      <ListSection title="PREFERENCIAS">
        <ListRow icon="globe" label="Idioma" value="Español" trailing="chevron" onPress={noop} />
        <ListRow
          icon="bell"
          label="Notificaciones"
          value="Activadas"
          trailing="chevron"
          onPress={noop}
        />
      </ListSection>
      <ListSection title="AYUDA">
        <ListRow icon="file" label="Centro de ayuda" trailing="chevron" onPress={noop} />
      </ListSection>
      <ListSection>
        <ListRow icon="log-out" label="Cerrar sesión" tone="danger" onPress={noop} />
      </ListSection>
    </>
  );
}

function Campos() {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  return (
    <>
      <TextField
        label="Correo"
        icon="mail"
        placeholder="nombre@correo.com"
        value={correo}
        onChangeText={setCorreo}
      />
      <TextField
        label="Contraseña"
        icon="lock"
        placeholder="Mínimo 8 caracteres"
        secureTextEntry
        value={clave}
        onChangeText={setClave}
      />
      <Button label="Entrar" onPress={noop} />
      <View style={styles.gap} />
      <Button label="Crear cuenta" variant="secondary" onPress={noop} />
      <View style={styles.gap} />
      <Button label="Explorar sin cuenta" variant="text" onPress={noop} />
    </>
  );
}

function Estado() {
  return (
    <StateView
      icon="check"
      title="¡Hecho!"
      body="Tus cambios se han guardado. Ya puedes seguir con tu viaje."
      primary={{ label: "Continuar", onPress: noop }}
      secondary={{ label: "Ver detalles", onPress: noop }}
    />
  );
}

function Cabecera() {
  return (
    <>
      <ScreenHeader
        title="Ficha del viaje"
        backLabel="Volver"
        onBack={noop}
        action={{ icon: "pencil", label: "Editar", onPress: noop }}
      />
      <Card>
        <Text>Contenido dentro de una tarjeta</Text>
      </Card>
    </>
  );
}

function Viajes() {
  const [filtro, setFiltro] = useState("all");
  return (
    <>
      <LargeTitle
        title="Mis viajes"
        action={{ label: "Nuevo viaje", icon: "plus", onPress: noop }}
      />
      <SegmentedTabs
        items={[
          { value: "all", label: "Todos" },
          { value: "upcoming", label: "Próximos" },
          { value: "past", label: "Pasados" },
        ]}
        value={filtro}
        onChange={setFiltro}
      />
      <View style={styles.gap} />
      <View style={styles.items}>
        <TripCard
          id="kioto"
          title="Kioto"
          dates="14–17 oct 2026"
          subtitle="Plan de Marta R. · día 1 de 3"
          badge={{ label: "En curso", tone: "accent" }}
          onPress={noop}
        />
        <TripCard
          id="lisboa"
          title="Lisboa"
          dates="14–17 feb 2027"
          subtitle="Sin plan todavía"
          badge={{ label: "Faltan 58 días", tone: "neutral" }}
          onPress={noop}
        />
        <TripCard
          id="roma"
          title="Roma"
          dates="jun 2024"
          subtitle="Importado desde tus fotos"
          badge={{ label: "Borrador", tone: "danger" }}
          onPress={noop}
        />
        <TripCard
          id="largo"
          title={"Un viaje con un nombre larguísimo por toda la costa del Mediterráneo oriental"}
          dates="1–30 sep 2027"
          subtitle={"Subtítulo muy largo que no cabe en una sola línea de la tarjeta de viaje"}
          badge={{ label: "Aviso", tone: "warning" }}
          onPress={noop}
        />
      </View>
    </>
  );
}

function Dias() {
  const [dia, setDia] = useState("1");
  return (
    <SegmentedTabs
      variant="underline"
      items={[
        { value: "1", label: "Día 1" },
        { value: "2", label: "Día 2" },
        { value: "3", label: "Día 3" },
      ]}
      value={dia}
      onChange={setDia}
    />
  );
}

const rutas = [
  { key: "descubrir", name: "descubrir" },
  { key: "guardados", name: "guardados" },
  { key: "mis-viajes", name: "mis-viajes" },
  { key: "perfil", name: "perfil" },
];
const titulos: Record<string, { options: { title: string } }> = {
  descubrir: { options: { title: "Descubrir" } },
  guardados: { options: { title: "Guardados" } },
  "mis-viajes": { options: { title: "Mis viajes" } },
  perfil: { options: { title: "Perfil" } },
};

function Barra() {
  const [indice, setIndice] = useState(2);
  return (
    <View style={styles.barra}>
      <TabBar
        state={{ index: indice, routes: rutas }}
        descriptors={titulos}
        emitter={{ emit: () => ({ defaultPrevented: false }) }}
        navigateToTab={(clave) => {
          setIndice(rutas.findIndex((r) => r.key === clave));
        }}
        icons={{
          descubrir: "compass",
          guardados: "bookmark",
          "mis-viajes": "suitcase",
          perfil: "user",
        }}
        bottomInset={0}
      />
    </View>
  );
}

function Todas() {
  const [texto, setTexto] = useState("");
  return (
    <>
      <LargeTitle
        title="Mis viajes"
        action={{ label: "Nuevo viaje", icon: "plus", onPress: noop }}
      />
      <Seccion titulo="Botones">
        <Button label="Primario" onPress={noop} />
        <Button label="Primario con icono" icon="plus" onPress={noop} />
        <Button label="Secundario" variant="secondary" onPress={noop} />
        <Button label="Peligro" variant="danger" icon="trash" onPress={noop} />
        <Button label="Texto" variant="text" onPress={noop} />
        <Button label="Cargando" loading onPress={noop} />
        <Button label="Deshabilitado" disabled onPress={noop} />
      </Seccion>
      <Seccion titulo="Campos">
        <TextField label="Con ayuda" help="Texto de ayuda" value={texto} onChangeText={setTexto} />
        <TextField
          label="Con error"
          error="Este campo no es válido"
          value={texto}
          onChangeText={setTexto}
        />
      </Seccion>
      <Seccion titulo="Avisos">
        <Banner tone="info" text="Aviso informativo" />
        <Banner tone="warning" text="Sin conexión. Te enseñamos lo que tienes guardado." />
        <Banner
          tone="danger"
          text="La búsqueda no está disponible ahora"
          action={{ label: "Reintentar", onPress: noop }}
        />
      </Seccion>
      <Seccion titulo="Etiquetas">
        <StatusBadge label="En curso" tone="accent" />
        <StatusBadge label="Faltan 58 días" tone="neutral" />
        <StatusBadge label="Aviso" tone="warning" />
        <StatusBadge label="Borrador" tone="danger" />
      </Seccion>
      <Seccion titulo="Filas">
        <ListSection>
          <ListRow label="Español" trailing="check" onPress={noop} />
          <ListRow label="English" onPress={noop} />
          <ListRow label={"Una etiqueta muy larga ".repeat(8)} value={"valor largo ".repeat(12)} />
        </ListSection>
      </Seccion>
    </>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={styles.seccion}>
      <Text variant="secondary">{titulo}</Text>
      <View style={styles.gap} />
      <View style={styles.items}>{children}</View>
    </View>
  );
}

export function Piezas() {
  const { vista } = useLocalSearchParams<{ vista?: string }>();
  const contenido =
    vista === "filas" ? (
      <Filas />
    ) : vista === "campos" ? (
      <Campos />
    ) : vista === "estado" ? (
      <Estado />
    ) : vista === "cabecera" ? (
      <Cabecera />
    ) : vista === "viajes" ? (
      <Viajes />
    ) : vista === "dias" ? (
      <Dias />
    ) : vista === "barra" ? (
      <Barra />
    ) : (
      <Todas />
    );
  if (vista === "estado" || vista === "barra") {
    return <View style={styles.pantalla}>{contenido}</View>;
  }
  return (
    <ScrollView style={styles.pantalla} contentContainerStyle={styles.contenido}>
      {contenido}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colors.background },
  contenido: { padding: spacing.lg3 },
  seccion: { marginBottom: spacing.lg },
  gap: { height: spacing.sm },
  items: { gap: spacing.sm },
  barra: { flex: 1, justifyContent: "flex-end" },
});
