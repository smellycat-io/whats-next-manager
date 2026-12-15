import { Pressable, StyleSheet, Text } from "react-native";
import { colors, radius, spacing } from "./theme";

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** A text-only link-style button instead of a filled one. */
  quiet?: boolean;
}

export function Button({ label, onPress, disabled = false, quiet = false }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [quiet ? styles.quiet : styles.filled, (pressed || disabled) && styles.dimmed]}
    >
      <Text style={quiet ? styles.quietLabel : styles.filledLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filled: {
    backgroundColor: colors.accent,
    borderRadius: radius,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
  },
  quiet: { paddingVertical: spacing.sm },
  dimmed: { opacity: 0.6 },
  filledLabel: { color: colors.accentText, fontSize: 16, fontWeight: "600" },
  quietLabel: { color: colors.accent, fontSize: 15 },
});
