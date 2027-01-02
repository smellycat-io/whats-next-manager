import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { colors, radius, spacing, type } from "../theme";
import type { DragReorder } from "../useDragReorder";

interface ListSectionProps {
  title: string;
  /** Beside the title: a count, or "3 open · 2 done". */
  count: string;
  open: boolean;
  onToggle: () => void;
  /** A sprint's backlog or open questions take their own look. */
  style?: ViewStyle;
  titleColor?: string;
  /** Beside the title, such as the Sprint info icon. */
  info?: ReactNode;
  /** A place's heading takes a dropped row (`useDragReorder`'s `target(null, zone)`), open or closed. */
  dropTarget?: ReturnType<DragReorder["target"]>;
  children: ReactNode;
}

/** One section of a List that collapses, as on the web (LIST.md): tap its heading to open or close it. */
export function ListSection({ title, count, open, onToggle, style, titleColor = colors.text, info, dropTarget, children }: ListSectionProps) {
  return (
    <View style={[styles.section, style]}>
      <View ref={dropTarget?.ref} collapsable={false}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} hitSlop={spacing.sm} style={[styles.header, dropTarget?.over && styles.dropping]}>
          <Text style={[styles.title, { color: titleColor }]}>
            {open ? "▾" : "▸"} {title}
          </Text>
          {info}
          <Text style={styles.count}>{count}</Text>
        </Pressable>
      </View>
      {open && <View style={styles.body}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, minHeight: 32 },
  title: { ...type.label, flex: 1 },
  count: { ...type.small, color: colors.muted },
  dropping: { borderRadius: radius, backgroundColor: colors.surfaceSunk },
  body: { gap: spacing.sm },
});
