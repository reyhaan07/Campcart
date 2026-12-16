import { Alert, Platform, type AlertButton } from "react-native";

/** Alert.alert that also works in the web app (react-native-web's Alert does nothing).
 *  On the web, a dialog with several buttons becomes window.confirm: OK runs the last non-cancel
 *  button, Cancel runs the cancel/first button. A dialog with one or no button becomes window.alert. */
export function alert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (Platform.OS !== "web") {
    Alert.alert(title, message, buttons);
    return;
  }
  const text = message ? `${title}\n\n${message}` : title;
  if (buttons && buttons.length > 1) {
    const isCancel = (b: AlertButton) => b.style === "cancel" || b.text === "Cancel";
    const primary = [...buttons].reverse().find((b) => !isCancel(b)) ?? buttons[buttons.length - 1];
    const other = buttons.find(isCancel) ?? buttons.find((b) => b !== primary);
    if (window.confirm(`${text}\n\nOK: ${primary.text}`)) primary.onPress?.();
    else other?.onPress?.();
    return;
  }
  window.alert(text);
  buttons?.[0]?.onPress?.();
}
