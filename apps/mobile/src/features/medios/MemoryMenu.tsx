import { colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text as NativeText,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import type { Memory } from "./memories";

// Medidas del boceto RecuerdoMenu: el botón, el ancho del menú y el alto de cada opción.
const BUTTON = 44;
const WIDTH = 176;
const ITEM_HEIGHT = 48;
const HEIGHT = 2 * ITEM_HEIGHT + 2 * spacing.xs;
const SETTLE_MS = 1500;

/**
 * El menú de un recuerdo propio (boceto RecuerdoMenu): «Editar» y «Borrar», junto a su botón. La
 * confirmación del borrado la pone quien lo usa. Va en un `Modal` para no quedar recortado por la
 * tarjeta ni debajo de la siguiente.
 */
export function MemoryMenu({
  memory,
  onEdit,
  onDelete,
  initiallyOpen = false,
}: {
  memory: Memory;
  onEdit: (memory: Memory) => void;
  onDelete: (memory: Memory) => void;
  initiallyOpen?: boolean;
}) {
  const { t } = useTranslation();
  const window = useWindowDimensions();
  const [open, setOpen] = useState(initiallyOpen);
  // Dónde está el botón en la ventana; sin medirlo, el menú sale arriba a la derecha.
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);
  const button = useRef<ViewInstance>(null);

  const measure = () => {
    button.current?.measureInWindow((x, y, width, height) => {
      const below = y + height;
      setAnchor({
        // Por la izquierda: en web el `Modal` puede medir más ancho que la app.
        left: Math.max(spacing.sm, x + width - WIDTH),
        // Sin sitio debajo, encima del botón.
        top: below + HEIGHT > window.height ? y - HEIGHT : below,
      });
    });
  };
  // Abierto ya al montar (maqueta): se mide cuando la pantalla se ha colocado.
  useEffect(() => {
    if (!initiallyOpen) return;
    const timer = setTimeout(() => {
      measureRef.current?.();
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [initiallyOpen]);
  const measureRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    measureRef.current = measure;
  });

  const close = () => {
    setOpen(false);
  };
  const choose = (action: (memory: Memory) => void) => {
    close();
    action(memory);
  };

  return (
    <View ref={button} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("medios.memoryMenu.more")}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          measure();
          setOpen(true);
        }}
        style={styles.button}
      >
        <Icon name="more" size={iconSize.back} strokeWidth={2.4} />
      </Pressable>
      <Modal
        visible={open}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={close}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("medios.memoryMenu.close")}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityRole="menu"
          style={[styles.menu, anchor ?? { left: spacing.xl, top: BUTTON * 2 }]}
        >
          <Item
            icon="pencil"
            label={t("medios.memoryMenu.edit")}
            onPress={() => {
              choose(onEdit);
            }}
          />
          <Item
            icon="trash"
            label={t("medios.memoryMenu.delete")}
            danger
            onPress={() => {
              choose(onDelete);
            }}
          />
        </View>
      </Modal>
    </View>
  );
}

function Item({
  icon,
  label,
  danger = false,
  onPress,
}: {
  icon: "pencil" | "trash";
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  const color = danger ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.item, danger && styles.divided]}
    >
      <Icon name={icon} size={iconSize.row} color={color} />
      <NativeText style={[styles.label, { color }]}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: BUTTON,
    minHeight: BUTTON,
    borderRadius: BUTTON / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.neutralLight,
  },
  menu: {
    position: "absolute",
    width: WIDTH,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    boxShadow: "0 8px 24px rgba(16,35,31,0.25)",
  },
  item: {
    minHeight: ITEM_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    paddingHorizontal: spacing.md2,
  },
  divided: { borderTopWidth: 1, borderTopColor: colors.border },
  label: { ...typography.bodyStrong },
});
