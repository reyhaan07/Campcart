/**
 * Animated icons (Lottie JSON from LottieFiles' free library, Lottie Simple License).
 *
 * To add one: save the Lottie JSON in this folder as `<name>.json` (one of the names below),
 * then uncomment its line. Any name left out falls back to a built-in animated icon,
 * so the app always works, with or without the files.
 */
export type AnimName =
  // empty screens
  | "cart-empty" | "no-orders" | "not-found" | "no-notifications" | "wishlist-empty"
  | "no-products" | "no-complaints" | "support-empty"
  // success moments
  | "success" | "payment-done" | "upload-done" | "celebrate"
  // loading & errors
  | "loading" | "no-internet"
  // tab bar
  | "tab-home" | "tab-search" | "tab-cart" | "tab-orders" | "tab-profile";

import type { AnimationObject } from "lottie-react-native";

/* eslint-disable @typescript-eslint/no-require-imports */
export const LOTTIE: Partial<Record<AnimName, AnimationObject>> = {
  // "cart-empty": require("./cart-empty.json"),
  // "no-orders": require("./no-orders.json"),
  // "not-found": require("./not-found.json"),
  // "no-notifications": require("./no-notifications.json"),
  // "wishlist-empty": require("./wishlist-empty.json"),
  // "no-products": require("./no-products.json"),
  // "no-complaints": require("./no-complaints.json"),
  // "support-empty": require("./support-empty.json"),
  // "success": require("./success.json"),
  // "payment-done": require("./payment-done.json"),
  // "upload-done": require("./upload-done.json"),
  // "celebrate": require("./celebrate.json"),
  // "loading": require("./loading.json"),
  // "no-internet": require("./no-internet.json"),
  // "tab-home": require("./tab-home.json"),
  // "tab-search": require("./tab-search.json"),
  // "tab-cart": require("./tab-cart.json"),
  // "tab-orders": require("./tab-orders.json"),
  // "tab-profile": require("./tab-profile.json"),
};
