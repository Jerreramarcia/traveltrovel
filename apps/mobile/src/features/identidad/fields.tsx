import { colors, controlHeight, fonts, radius, spacing } from "@app/ui";
import type { ReactNode } from "react";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";
import { Pressable, StyleSheet, Text as NativeText, TextInput, View } from "react-native";

// El tema de @app/ui aún no tiene color de error: se define aquí hasta que lo tenga.
const DANGER = "#B3261E";

type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  onBlur?: () => void;
  error?: string | undefined;
  hint?: string;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address" | "numeric";
  autoCapitalize?: "none" | "sentences";
  multiline?: boolean;
  returnKeyType?: "default" | "search" | "done";
  onSubmitEditing?: () => void;
  autoComplete?: "email" | "password" | "new-password" | "name" | "off";
  textContentType?: "emailAddress" | "password" | "newPassword" | "name" | "none";
};

export function TextField({ label, error, hint, onBlur, ...input }: TextFieldProps) {
  return (
    <View style={styles.field}>
      <NativeText style={styles.label}>{label}</NativeText>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={input.keyboardType === "email-address" ? "none" : "sentences"}
        autoCorrect={false}
        onBlur={onBlur}
        style={[
          styles.input,
          input.multiline === true && styles.inputMultiline,
          error !== undefined && styles.inputError,
        ]}
        {...input}
      />
      {error !== undefined ? (
        <FieldError message={error} />
      ) : hint !== undefined ? (
        <NativeText style={styles.hint}>{hint}</NativeText>
      ) : null}
    </View>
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
  children?: ReactNode;
};

/** El texto visible (`children`) puede llevar enlaces; `label` es el nombre accesible. */
export function Checkbox({ label, checked, onChange, error, children }: CheckboxProps) {
  return (
    <View style={styles.field}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        onPress={() => {
          onChange(!checked);
        }}
        style={styles.checkboxRow}
      >
        <View style={[styles.box, checked && styles.boxChecked]}>
          {checked ? <NativeText style={styles.tick}>✓</NativeText> : null}
        </View>
        <NativeText style={styles.checkboxText}>{children ?? label}</NativeText>
      </Pressable>
      {error !== undefined ? <FieldError message={error} /> : null}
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
      <View style={styles.codeWrap}>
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

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: colors.text },
  input: {
    minHeight: controlHeight.default,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: spacing.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.text,
  },
  inputMultiline: { minHeight: 96, paddingVertical: spacing.md, textAlignVertical: "top" },
  inputError: { borderColor: DANGER },
  hint: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  error: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: DANGER },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    minHeight: controlHeight.min,
  },
  box: {
    width: 24,
    height: 24,
    marginTop: 2,
    borderRadius: radius.sm / 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  boxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  tick: { color: "#FFFFFF", fontWeight: "700" },
  checkboxText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  codeWrap: { height: controlHeight.default + spacing.sm },
  codeRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  codeBox: {
    flex: 1,
    height: controlHeight.default + spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  codeDigit: { fontFamily: fonts.heading, fontSize: 22, color: colors.text },
  codeInput: { ...StyleSheet.absoluteFill, color: "transparent", fontSize: 1 },
});
