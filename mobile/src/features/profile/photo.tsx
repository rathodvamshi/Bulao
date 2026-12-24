import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { queryKeys, queryScopeId } from "../../api/queryConfig";
import { uploadImage } from "../../api/uploadImage";
import { useAuth } from "../../auth";
import { Button, Copy, Failure } from "../../components/ui";
import { t } from "../../i18n/en";
import { updateScopedPersonalCaches } from "./identityHelpers";

export function PhotoUpload() {
  const client = useQueryClient();
  const auth = useAuth();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const scopeId = queryScopeId(userId, token);
  const identityRef = useRef({ userId, scopeId, token });
  identityRef.current = { userId, scopeId, token };
  const lockRef = useRef(false);

  const upload = useMutation({
    mutationFn: async () => {
      if (lockRef.current) return null;
      lockRef.current = true;
      const expected = { ...identityRef.current };
      try {
        if (!expected.token) throw new Error("Please sign in first.");
        const picked = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
        if (picked.canceled) return null;
        const photo = picked.assets[0];
        if (!photo) throw new Error(t("photoError"));
        if (
          identityRef.current.userId !== expected.userId ||
          identityRef.current.token !== expected.token
        ) {
          return null;
        }
        const uploaded = await uploadImage(photo, "profile", {
          expectedToken: expected.token,
          expectedUserId: expected.userId,
          isTargetValid: () =>
            identityRef.current.userId === expected.userId &&
            identityRef.current.token === expected.token,
        });
        if (
          identityRef.current.userId !== expected.userId ||
          identityRef.current.token !== expected.token
        ) {
          return null;
        }
        return { expected, uploaded };
      } finally {
        lockRef.current = false;
      }
    },
    onSuccess: (result) => {
      if (!result) return;
      if (identityRef.current.userId !== result.expected.userId) return;
      const nextPhotoUrl =
        result.uploaded.thumbnailUrl || result.uploaded.mediumUrl || result.uploaded.fullUrl;
      if (nextPhotoUrl) {
        updateScopedPersonalCaches(client, result.expected.scopeId, {
          photoUrl: nextPhotoUrl,
        });
      }
      void client.invalidateQueries({ queryKey: queryKeys.me(result.expected.scopeId) });
      void client.invalidateQueries({ queryKey: ["profiles", result.expected.scopeId] });
    },
  });
  return (
    <>
      <Button
        label={t("addPhoto")}
        secondary
        disabled={upload.isPending}
        onPress={() => upload.mutate()}
      />
      {upload.isPending && <Copy>{t("busy")}</Copy>}
      {upload.error && <Failure error={upload.error} />}
    </>
  );
}
