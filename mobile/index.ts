// Polyfills must load before anything that uses URL or WebCrypto (supabase-js). expo-router/entry goes last.
import "react-native-url-polyfill/auto";
import "./src/lib/webcrypto";
import "expo-router/entry";
