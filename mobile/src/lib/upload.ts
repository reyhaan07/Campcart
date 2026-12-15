import * as ImagePicker from "expo-image-picker";
import * as Crypto from "expo-crypto";
import { supabase } from "./supabase";

export interface Picked { uri: string; mimeType: string; size?: number }

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

/** Opens the photo library. Returns [] if the user cancels or denies permission. */
export async function pickImages(limit = 1): Promise<Picked[]> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error("Allow photo access in Settings to add pictures.");
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"], allowsMultipleSelection: limit > 1, selectionLimit: limit, quality: 0.7,
  });
  if (res.canceled || !res.assets) return [];
  return res.assets.map((a) => ({ uri: a.uri, mimeType: a.mimeType ?? "image/jpeg", size: a.fileSize }));
}

/** Uploads into the caller's own folder ("<user-id>/<random>.<ext>"). Storage policies reject any
 *  other folder, and the backend re-checks the path before linking the file to a record. */
export async function uploadToBucket(bucket: string, userId: string, file: Picked): Promise<string> {
  if (!ALLOWED.includes(file.mimeType)) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size && file.size > MAX_BYTES) throw new Error("Image is larger than 5 MB.");
  const body = await (await fetch(file.uri)).arrayBuffer();
  if (body.byteLength > MAX_BYTES) throw new Error("Image is larger than 5 MB.");
  const ext = file.mimeType.split("/")[1].replace("jpeg", "jpg");
  const path = `${userId}/${Crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: file.mimeType, upsert: false });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}
