import { StyleSheet, Text } from "react-native";
import { colors, radius, spacing } from "./theme";

/** A failed call or a notice, shown where it happened. */
export function StatusMessage({ text, error = false }: { text: string; error?: boolean }) {
  return <Text style={[styles.message, error && styles.error]}>{text}</Text>;
}

const styles = StyleSheet.create({
  message: { color: colors.muted, padding: spacing.sm, borderRadius: radius },
  error: { color: colors.error, backgroundColor: colors.errorBg },
});
