import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { filterKey, ladderGroups, spacesByMostUsed, type SpaceItem, type TaskDirectory } from "life-dashboard-task-rules";
import { colors, radius, radiusPill, spacing, type } from "../theme";
import { Card, TextLink } from "./Card";

interface SpacesMenuProps {
  items: SpaceItem[];
  directory: TaskDirectory;
  /** How often each space was opened on this phone, by filterKey. */
  visits: Record<string, number>;
  /** The space whose dashboard this is, highlighted; none on Home. */
  current?: { kind: SpaceItem["kind"]; id: string };
  onOpen: (item: SpaceItem) => void;
  onEditLadder: () => void;
}

/**
 * "Areas, workspaces and projects" (BUDGETS.md, Dashboards): every space
 * in Priority Ladder order, or by most used on this phone.
 */
export function SpacesMenu({ items, directory, visits, current, onOpen, onEditLadder }: SpacesMenuProps) {
  const [order, setOrder] = useState<"ladder" | "used">("ladder");
  const levelName = (item: SpaceItem) => directory.levelsByUrgency().find((level) => level.id === item.levelId)?.name ?? "No level";

  const chip = (item: SpaceItem, showLevel: boolean) => {
    const on = current !== undefined && filterKey(current) === filterKey(item);
    return (
      <Pressable
        key={filterKey(item)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${item.name}, ${item.detail}, ${item.openCount} open`}
        onPress={() => onOpen(item)}
        style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
      >
        <View>
          <Text style={styles.chipName}>{item.name}</Text>
          <Text style={styles.chipDetail}>{showLevel ? `${item.detail} · ${levelName(item)}` : item.detail}</Text>
        </View>
        <Text style={styles.chipCount}>{item.openCount}</Text>
      </Pressable>
    );
  };

  return (
    <Card title="Areas, workspaces and projects" sub={order === "ladder" ? "Most basic needs first" : "Most visited first"}>
      <View style={styles.segmented} accessibilityRole="tablist">
        {(["ladder", "used"] as const).map((each) => (
          <Pressable key={each} accessibilityRole="tab" accessibilityState={{ selected: order === each }} onPress={() => setOrder(each)} style={[styles.segment, order === each && styles.segmentOn]}>
            <Text style={[styles.segmentLabel, order === each && styles.segmentLabelOn]}>{each === "ladder" ? "Ladder order" : "Most used"}</Text>
          </Pressable>
        ))}
      </View>
      {order === "ladder" ? (
        ladderGroups(items, directory).map((group) => (
          <View key={group.levelId ?? "none"} style={styles.group}>
            <View style={styles.level}>
              {group.position !== null && <Text style={styles.position}>{group.position}</Text>}
              <Text style={styles.levelName}>{group.name}</Text>
            </View>
            <View style={styles.chips}>{group.items.length ? group.items.map((item) => chip(item, false)) : <Text style={styles.chipDetail}>Nothing here yet</Text>}</View>
          </View>
        ))
      ) : (
        <View style={styles.chips}>{spacesByMostUsed(items, visits).map((item) => chip(item, true))}</View>
      )}
      <TextLink label="Edit ladder" onPress={onEditLadder} />
    </Card>
  );
}

const styles = StyleSheet.create({
  segmented: { flexDirection: "row", alignSelf: "flex-start", backgroundColor: colors.surfaceSunk, borderRadius: radiusPill, padding: 2 },
  segment: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radiusPill },
  segmentOn: { backgroundColor: colors.accent },
  segmentLabel: { ...type.label, color: colors.text },
  segmentLabelOn: { color: colors.accentText },
  group: { gap: spacing.sm },
  level: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  position: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.surfaceSunk, textAlign: "center", lineHeight: 20, fontSize: 12, color: colors.text, overflow: "hidden" },
  levelName: { ...type.label, color: colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  chipOn: { borderColor: colors.accent, borderWidth: 2, backgroundColor: colors.surfaceSunk },
  pressed: { backgroundColor: colors.surfaceSunk },
  chipName: { ...type.label, color: colors.text },
  chipDetail: { fontSize: 12, color: colors.muted },
  chipCount: { fontSize: 12, color: colors.muted },
});
