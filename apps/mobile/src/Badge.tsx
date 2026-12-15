import { StyleSheet, Text } from "react-native";
import { NEUTRAL_TONE, type BadgeTone } from "./theme";

/** A small rounded label, like the web app's `.badge`. */
export function Badge({ label, tone = NEUTRAL_TONE }: { label: string; tone?: BadgeTone }) {
  return <Text style={[styles.badge, tone]}>{label}</Text>;
}

const styles = StyleSheet.create({
  badge: {
    fontSize: 12,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
    overflow: "hidden",
  },
});
