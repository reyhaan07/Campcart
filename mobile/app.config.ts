import { existsSync } from "fs";
import type { ConfigContext, ExpoConfig } from "expo/config";

// app.json holds the config; this only adds Firebase for Android push notifications once
// google-services.json exists (Firebase console → Project settings → Android app → download).
// An EAS file environment variable named GOOGLE_SERVICES_JSON can supply it instead.
export default ({ config }: ConfigContext): ExpoConfig => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? (existsSync("./google-services.json") ? "./google-services.json" : undefined);
  return {
    ...config,
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  } as ExpoConfig;
};
