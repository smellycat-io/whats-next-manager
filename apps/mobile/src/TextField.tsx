import { StyleSheet, TextInput, type TextInputProps } from "react-native";
import { colors, radius, spacing } from "./theme";

/** A text input in the app's style; takes every TextInput prop. */
export function TextField({ style, ...props }: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} style={[styles.field, style]} {...props} />;
}

const styles = StyleSheet.create({
  field: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
    color: colors.text,
  },
});
