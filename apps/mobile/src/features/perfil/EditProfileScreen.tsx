import { zodResolver } from "@hookform/resolvers/zod";
import { NameSchema, UsernameSchema } from "@app/contracts/schemas";
import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { authErrorKey, FieldError, FormTextField } from "../identidad";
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
    <SubScreen title={t("editProfile.title")}>
      <WithProfile>{(profile) => <EditProfileForm profile={profile} />}</WithProfile>
    </SubScreen>
  );
}

function EditProfileForm({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const router = useRouter();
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
      router.back();
      return;
    }
    const result = await save(patch);
    if (result.ok) {
      router.back();
    } else if (result.code === "USERNAME_TAKEN") {
      setUsernameTaken(true);
    } else {
      setFormError(t(authErrorKey(result)));
    }
  });

  return (
    <>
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
      <Button
        label={t("editProfile.submit")}
        disabled={isSubmitting}
        onPress={() => {
          void submit();
        }}
      />
    </>
  );
}
