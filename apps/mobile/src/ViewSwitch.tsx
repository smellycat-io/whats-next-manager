import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { colors, radiusPill, spacing, type } from "./theme";

interface ViewSwitchProps<View extends string> {
  views: { view: View; label: string }[];
  current: View;
  onChange: (view: View) => void;
}

/** A space's views as one pill-shaped switch under its title, scrolling sideways when it doesn't fit (like the web's). */
export function ViewSwitch<View extends string>({ views, current, onChange }: ViewSwitchProps<View>) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.track} contentContainerStyle={styles.content} accessibilityRole="tablist" accessibilityLabel="Views">
      {views.map(({ view, label }) => (
        <Pressable key={view} accessibilityRole="tab" accessibilityState={{ selected: view === current }} onPress={() => onChange(view)} style={[styles.view, view === current && styles.on]}>
          <Text style={[styles.label, view === current && styles.labelOn]}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  track: { flexGrow: 0, borderRadius: radiusPill, backgroundColor: colors.surfaceSunk },
  content: { padding: 4, gap: 2 },
  view: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radiusPill },
  on: { backgroundColor: colors.accent },
  label: { ...type.label, color: colors.text },
  labelOn: { color: colors.accentText },
});
