import { zodResolver } from "@hookform/resolvers/zod";
import { NameSchema, UsernameSchema } from "@app/contracts/schemas";
import { Button, colors, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { z } from "zod";
import { authErrorKey } from "../identidad";
import { FieldError, FormTextField } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import type { Profile, ProfilePatch } from "./api";
import { SubScreen, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

// El usuario se normaliza como lo hace la API: sin espacios y en minúsculas.
const schema = z.object({
  name: NameSchema,
  username: z.string().trim().toLowerCase().pipe(UsernameSchema),
  city: z.string().trim().max(80),
  bio: z.string().trim().max(280),
});
type Input = z.input<typeof schema>;
type Output = z.output<typeof schema>;

export function EditProfileScreen() {
  const { t } = useTranslation();
  return (
    <WithProfile title={t("editProfile.heading")} label={t("editProfile.title")}>
      {(profile) => <EditProfileForm profile={profile} />}
    </WithProfile>
  );
}

function EditProfileForm({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const goBack = useGoBack("/ajustes");
  const save = useSaveProfile();
  const [usernameTaken, setUsernameTaken] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: profile.name,
      username: profile.username,
      city: profile.city ?? "",
      bio: profile.bio ?? "",
    },
  });

  const submit = handleSubmit(async (values) => {
    setUsernameTaken(false);
    setFormError(null);
    // Solo lo que cambió: así no se pide un usuario que ya es el tuyo.
    const patch: ProfilePatch = {};
    if (values.name !== profile.name) patch.name = values.name;
    if (values.username !== profile.username) patch.username = values.username;
    if ((values.city || null) !== profile.city) patch.city = values.city || null;
    if ((values.bio || null) !== profile.bio) patch.bio = values.bio || null;
    if (Object.keys(patch).length === 0) {
      goBack();
      return;
    }
    const result = await save(patch);
    if (result.ok) {
      goBack();
    } else if (result.code === "USERNAME_TAKEN") {
      setUsernameTaken(true);
    } else {
      setFormError(t(authErrorKey(result)));
    }
  });

  return (
    <SubScreen
      title={t("editProfile.heading")}
      label={t("editProfile.title")}
      gap={spacing.md2}
      footer={
        <Button
          label={t("editProfile.submit")}
          disabled={isSubmitting}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <View style={styles.avatar}>
        <NativeText style={styles.initial}>{profile.name.charAt(0).toUpperCase()}</NativeText>
      </View>
      <FormTextField
        control={control}
        name="name"
        label={t("editProfile.name")}
        autoComplete="name"
        textContentType="name"
        errorMessage={errors.name ? t("editProfile.nameInvalid") : undefined}
      />
      <FormTextField
        control={control}
        name="username"
        label={t("editProfile.username")}
        hint={t("editProfile.usernameHint")}
        autoCapitalize="none"
        autoComplete="off"
        textContentType="none"
        errorMessage={
          errors.username
            ? t("editProfile.usernameInvalid")
            : usernameTaken
              ? t("editProfile.usernameTaken")
              : undefined
        }
      />
      <FormTextField
        control={control}
        name="city"
        label={t("editProfile.city")}
        icon="map-pin"
        errorMessage={errors.city ? t("editProfile.cityInvalid") : undefined}
      />
      <FormTextField
        control={control}
        name="bio"
        label={t("editProfile.bio")}
        multiline
        errorMessage={errors.bio ? t("editProfile.bioInvalid") : undefined}
      />
      {formError !== null ? <FieldError message={formError} /> : null}
    </SubScreen>
  );
}

// Avatar del boceto: 64 con la inicial a 30. «Cambiar foto» llega con las fotos (otra fase).
const AVATAR = 64;

const styles = StyleSheet.create({
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { ...typography.avatarInitialSmall, color: colors.white },
});
