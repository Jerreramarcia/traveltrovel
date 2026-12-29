import {
  borderWidth,
  colors,
  controlHeight,
  Icon,
  type IconName,
  layout,
  opacity,
  radius,
  spacing,
  TextField as UiTextField,
  typography,
} from "@app/ui";
import type { ReactNode } from "react";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";
import { Pressable, StyleSheet, Text as NativeText, TextInput, View } from "react-native";

type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  onBlur?: () => void;
  error?: string | undefined;
  hint?: string;
  icon?: IconName;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?:
    "default" | "email-address" | "numeric" | "decimal-pad" | "numbers-and-punctuation";
  autoCapitalize?: "none" | "sentences" | "characters";
  maxLength?: number;
  multiline?: boolean;
  returnKeyType?: "default" | "search" | "done";
  onSubmitEditing?: () => void;
  autoComplete?: "email" | "password" | "new-password" | "name" | "off";
  textContentType?: "emailAddress" | "password" | "newPassword" | "name" | "none";
};

/**
 * Campo de texto de `@app/ui` sin margen inferior: las pantallas que lo usan separan sus
 * elementos con `gap`. `hint` es la ayuda de la pieza.
 */
export function TextField({ label, error, hint, onBlur, ...input }: TextFieldProps) {
  return (
    <UiTextField
      label={label}
      autoCapitalize={input.keyboardType === "email-address" ? "none" : "sentences"}
      autoCorrect={false}
      onBlur={onBlur}
      flush
      {...(error === undefined ? {} : { error })}
      {...(hint === undefined ? {} : { help: hint })}
      {...input}
    />
  );
}

export function FieldError({ message }: { message: string }) {
  return (
    <NativeText accessibilityRole="alert" style={styles.error}>
      {message}
    </NativeText>
  );
}

type FormProps<T extends FieldValues> = { control: Control<T>; name: Path<T> };

export function FormTextField<T extends FieldValues>({
  control,
  name,
  ...props
}: FormProps<T> &
  Omit<TextFieldProps, "value" | "onChangeText" | "error"> & {
    errorMessage?: string;
  }) {
  const { errorMessage, ...rest } = props;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <TextField
          {...rest}
          value={field.value}
          onChangeText={field.onChange}
          onBlur={field.onBlur}
          error={errorMessage}
        />
      )}
    />
  );
}

type CheckboxProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | undefined;
  /** Fila en tarjeta blanca con la casilla a la derecha (primeros pasos). */
  card?: boolean;
  /** Segunda línea gris bajo el texto (Notificaciones, Privacidad). */
  description?: string;
  /** Con `card`: fila de 56 en vez de 52 (Notificaciones). */
  tall?: boolean;
  /** Tarjeta con borde y la casilla a la izquierda: se tiñe al marcarla (Privacidad). */
  panel?: boolean;
  /** No se puede cambiar. */
  disabled?: boolean;
  children?: ReactNode;
};

/** El texto visible (`children`) puede llevar enlaces; `label` es el nombre accesible. */
export function Checkbox({
  label,
  checked,
  onChange,
  error,
  card = false,
  description,
  tall = false,
  panel = false,
  disabled = false,
  children,
}: CheckboxProps) {
  const text = card || panel ? styles.cardText : styles.checkboxText;
  return (
    <View style={styles.field}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityHint={description}
        accessibilityState={disabled ? { checked, disabled } : { checked }}
        {...(disabled ? { disabled } : {})}
        onPress={() => {
          onChange(!checked);
        }}
        style={
          panel
            ? [styles.panelRow, checked && styles.panelRowChecked, disabled && styles.disabled]
            : card
              ? [styles.cardRow, tall && styles.cardRowTall, disabled && styles.disabled]
              : [styles.checkboxRow, disabled && styles.disabled]
        }
      >
        {card ? null : <Box checked={checked} large={panel} />}
        {description === undefined ? (
          <NativeText style={[text, styles.grow]}>{children ?? label}</NativeText>
        ) : (
          <View style={styles.grow}>
            <NativeText style={text}>{children ?? label}</NativeText>
            <NativeText style={styles.description}>{description}</NativeText>
          </View>
        )}
        {card ? <Box checked={checked} /> : null}
      </Pressable>
      {error !== undefined ? <FieldError message={error} /> : null}
    </View>
  );
}

export function Box({ checked, large = false }: { checked: boolean; large?: boolean }) {
  return (
    <View style={[styles.box, large && styles.boxLarge, checked && styles.boxChecked]}>
      {checked ? (
        <Icon
          name="check"
          size={large ? BOX_TICK_LARGE : BOX_TICK}
          color={colors.white}
          strokeWidth={3}
        />
      ) : null}
    </View>
  );
}

export function FormCheckbox<T extends FieldValues>({
  control,
  name,
  errorMessage,
  ...props
}: FormProps<T> &
  Omit<CheckboxProps, "checked" | "onChange" | "error"> & {
    errorMessage?: string;
  }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Checkbox
          {...props}
          checked={field.value === true}
          onChange={field.onChange}
          error={errorMessage}
        />
      )}
    />
  );
}

const CODE_LENGTH = 6;

type CodeFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string | undefined;
};

/** Seis casillas sobre un único campo: sirve el autocompletado de SMS y pegar el código. */
export function CodeField({ label, value, onChangeText, error }: CodeFieldProps) {
  return (
    <View style={styles.field}>
      <View>
        <View pointerEvents="none" style={styles.codeRow}>
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <View key={i} style={[styles.codeBox, error !== undefined && styles.inputError]}>
              <NativeText style={styles.codeDigit}>{value[i] ?? ""}</NativeText>
            </View>
          ))}
        </View>
        <TextInput
          accessibilityLabel={label}
          autoComplete="sms-otp"
          caretHidden
          keyboardType="number-pad"
          maxLength={CODE_LENGTH}
          onChangeText={(text) => {
            onChangeText(text.replace(/\D/g, "").slice(0, CODE_LENGTH));
          }}
          style={styles.codeInput}
          textContentType="oneTimeCode"
          value={value}
        />
      </View>
      {error !== undefined ? <FieldError message={error} /> : null}
    </View>
  );
}

export function FormCodeField<T extends FieldValues>({
  control,
  name,
  label,
  errorMessage,
}: FormProps<T> & { label: string; errorMessage?: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <CodeField
          label={label}
          value={field.value}
          onChangeText={field.onChange}
          error={errorMessage}
        />
      )}
    />
  );
}

/** Opción de una lista excluyente (Idioma, nuevo organizador): fila blanca con el círculo. */
export function RadioRow({
  label,
  checked,
  onPress,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked, selected: checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.radioRow}
    >
      <View style={[styles.radio, checked && styles.radioChecked]}>
        {checked ? <View style={styles.radioDot} /> : null}
      </View>
      <NativeText style={styles.radioLabel}>{label}</NativeText>
    </Pressable>
  );
}

// Casilla de los bocetos de acceso (22) y su marca (14).
const BOX_SIZE = 22;
const BOX_TICK = 14;
// Casilla grande de las tarjetas de Privacidad (26, radio 9) y su marca.
const BOX_LARGE = 26;
const BOX_LARGE_RADIUS = 9;
const BOX_TICK_LARGE = 16;
// Radio de los bocetos: círculo de 22 con un punto de 12 al elegirlo.
const RADIO = 22;
const RADIO_DOT = 12;

const styles = StyleSheet.create({
  disabled: { opacity: opacity.disabled },
  field: { gap: spacing.xs },
  inputError: { borderColor: colors.danger },
  error: { ...typography.caption, color: colors.danger },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: controlHeight.min,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    minHeight: 52,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md2,
  },
  grow: { flex: 1 },
  description: { ...typography.captionSmall, color: colors.textSecondary, marginTop: spacing.xxs },
  cardRowTall: {
    minHeight: layout.settingRow,
    paddingVertical: spacing.sm,
  },
  panelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: layout.settingCard,
    padding: spacing.md2,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.border,
  },
  panelRowChecked: { borderColor: colors.accent, backgroundColor: colors.accentTint },
  boxLarge: { width: BOX_LARGE, height: BOX_LARGE, borderRadius: BOX_LARGE_RADIUS },
  box: {
    width: BOX_SIZE,
    height: BOX_SIZE,
    borderRadius: radius.sm / 2,
    borderWidth: borderWidth.strong,
    borderColor: colors.borderInput,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  boxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkboxText: { ...typography.bodySmall, color: colors.text },
  cardText: { ...typography.bodyMedium, color: colors.text },
  radioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.default,
    paddingHorizontal: spacing.md2,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
  },
  radioLabel: { ...typography.bodyText, flex: 1, color: colors.text },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: borderWidth.strong,
    borderColor: colors.textSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  radioChecked: { borderColor: colors.accent },
  radioDot: {
    width: RADIO_DOT,
    height: RADIO_DOT,
    borderRadius: RADIO_DOT / 2,
    backgroundColor: colors.accent,
  },
  codeRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  codeBox: {
    flex: 1,
    minHeight: controlHeight.default + spacing.sm,
    borderRadius: radius.input,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  codeDigit: { ...typography.heading, color: colors.text },
  codeInput: { ...StyleSheet.absoluteFill, color: "transparent", fontSize: 1 },
});
