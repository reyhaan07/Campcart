// Polyfills must load before anything that uses URL (supabase-js). expo-router/entry goes last.
import "react-native-url-polyfill/auto";
import "expo-router/entry";
