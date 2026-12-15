import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { api } from "@/services/api";
import { useAction } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { pickImages, uploadToBucket } from "@/lib/upload";
import { Button, InlineError, Input, Loading, Muted, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";
import type { Me } from "@/types";

export default function ProfileEdit() {
  const { me, refreshMe } = useAuth();
  const act = useAction();
  const [name, setName] = useState(me?.full_name ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [avatar, setAvatar] = useState<{ uri: string; path: string } | null>(null);
  if (!me) return <Loading />;

  const changePhoto = () => act.run(async () => {
    const [file] = await pickImages(1);
    if (!file) return;
    const path = await uploadToBucket("avatars", me.id, file);
    setAvatar({ uri: file.uri, path });
  });

  const save = async () => {
    if (name.trim().length < 2) return act.setError("Enter your full name.");
    if (!/^\+?[0-9]{10,15}$/.test(phone.replace(/\s/g, ""))) return act.setError("Enter a valid mobile number.");
    const ok = await act.run(() => api.patch<Me>("/me", { full_name: name.trim(), phone: phone.replace(/\s/g, ""), ...(avatar ? { avatar_path: avatar.path } : {}) }));
    if (ok) { await refreshMe(); router.back(); }
  };

  const shown = avatar?.uri ?? me.avatar_url;
  return (
    <Screen>
      <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel="Change profile photo" style={{ alignSelf: "center", alignItems: "center", marginBottom: S.lg }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: C.brandSoft, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
          {shown ? <Image source={{ uri: shown }} style={{ width: 96, height: 96 }} /> : <Text style={{ fontSize: 36, color: C.brand, fontWeight: "700" }}>{(name || me.email)[0]?.toUpperCase()}</Text>}
        </View>
        <Text style={{ color: C.brand, fontWeight: "600", marginTop: S.sm }}>Change photo</Text>
      </Pressable>
      <Input label="Full name" value={name} onChangeText={setName} />
      <Input label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Input label="Email" value={me.email} editable={false} style={{ color: C.muted }} />
      <Muted style={{ marginTop: -S.sm, marginBottom: S.lg }}>Your email is your login and can't be changed here.</Muted>
      <InlineError message={act.error} />
      <Button title="Save" busy={act.busy} onPress={save} />
    </Screen>
  );
}
