import { Pressable, StyleSheet, Text } from "react-native";
import { colors, spacing, type } from "./theme";

/** An underlined accent link, like "Edit ladder", "See 3 more" or "Forgot password?". */
export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" hitSlop={spacing.sm} onPress={onPress}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { ...type.small, color: colors.accent, textDecorationLine: "underline" },
});
