import {
  CircleIconButton,
  colors,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useRef, useState } from "react";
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

// El botón ocupa poco a lo ancho (la fila del nombre no se parte) y su zona táctil llega a 44.
const BUTTON = 44;
const BUTTON_WIDTH = 24;
const SLOP = (BUTTON - BUTTON_WIDTH) / 2;
const WIDTH = 220;
const ITEM_HEIGHT = 48;

export type ReviewMenuItem = {
  icon: IconName;
  label: string;
  danger?: boolean;
  onPress: () => void;
};

/**
 * El «…» de una reseña: un menú junto a su botón, en un `Modal` para no quedar recortado por la
 * tarjeta. Las opciones las pone quien lo usa (la propia: «Editar» y «Borrar»; la ajena:
 * «Denunciar reseña» y «Dejar de ver a <nombre>»). `circle`: el botón es el círculo blanco de las
 * portadas (la página del creador), no los tres puntos sueltos.
 */
export function ReviewMenu({
  label,
  items,
  circle = false,
}: {
  label: string;
  items: ReviewMenuItem[];
  circle?: boolean;
}) {
  const { t } = useTranslation();
  const window = useWindowDimensions();
  const [open, setOpen] = useState(false);
  // Dónde está el botón en la ventana; sin medirlo, el menú sale arriba a la derecha.
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);
  const button = useRef<ViewInstance>(null);
  const height = items.length * ITEM_HEIGHT + 2 * spacing.xs;

  const measure = () => {
    button.current?.measureInWindow((x, y, width, buttonHeight) => {
      const below = y + buttonHeight;
      setAnchor({
        left: Math.max(spacing.sm, x + width - WIDTH),
        // Sin sitio debajo, encima del botón.
        top: below + height > window.height ? y - height : below,
      });
    });
  };
  const close = () => {
    setOpen(false);
  };
  const show = () => {
    measure();
    setOpen(true);
  };

  return (
    <View ref={button} collapsable={false}>
      {circle ? (
        <CircleIconButton
          icon="more"
          variant="onDark"
          accessibilityLabel={label}
          expanded={open}
          onPress={show}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: open }}
          hitSlop={{ left: SLOP, right: SLOP }}
          onPress={show}
          style={styles.button}
        >
          <Icon name="more" size={iconSize.row} color={colors.textSecondary} strokeWidth={2.4} />
        </Pressable>
      )}
      <Modal
        visible={open}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={close}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("comunidad.card.close")}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityRole="menu"
          style={[styles.menu, anchor ?? { right: spacing.xl, top: BUTTON * 2 }]}
        >
          {items.map((item, index) => {
            const color = item.danger === true ? colors.danger : colors.text;
            return (
              <Pressable
                key={item.label}
                accessibilityRole="menuitem"
                accessibilityLabel={item.label}
                onPress={() => {
                  close();
                  item.onPress();
                }}
                style={[styles.item, index > 0 && styles.divided]}
              >
                <Icon name={item.icon} size={iconSize.row} color={color} />
                <NativeText style={[styles.label, { color }]}>{item.label}</NativeText>
              </Pressable>
            );
          })}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    width: BUTTON_WIDTH,
    minHeight: BUTTON,
    alignItems: "center",
    justifyContent: "center",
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
  label: { ...typography.bodyStrong, flex: 1 },
});
