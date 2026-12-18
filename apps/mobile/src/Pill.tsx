import { Pressable, StyleSheet, Text } from "react-native";
import { colors, radiusPill, spacing, type } from "./theme";

interface PillProps {
  label: string;
  onPress: () => void;
  /** Chosen: filled with the accent. */
  on?: boolean;
  /** Sunk, with no border, like a suggestion. */
  soft?: boolean;
}

/** A rounded choice: a scope chip, an answer, a suggested question. */
export function Pill({ label, onPress, on = false, soft = false }: PillProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, soft && styles.soft, on && styles.on, pressed && styles.pressed]}
    >
      <Text style={[styles.label, on && styles.labelOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radiusPill, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  soft: { backgroundColor: colors.surfaceSunk, borderColor: colors.surfaceSunk },
  on: { backgroundColor: colors.accent, borderColor: colors.accent },
  pressed: { opacity: 0.7 },
  label: { ...type.label, color: colors.text },
  labelOn: { color: colors.accentText },
});
