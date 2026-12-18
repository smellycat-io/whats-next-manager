import { StyleSheet, Text, View } from "react-native";
import { dollars } from "life-dashboard-task-rules";
import { colors, radiusPill, spacing, type } from "../theme";

interface MeterProps {
  label: string;
  actual: number;
  budgeted: number;
  /** Shown under the bar, like the line's space. */
  detail?: string;
}

/** An amount against its budget: "$84 of $120" and a bar, red once it's over. */
export function Meter({ label, actual, budgeted, detail }: MeterProps) {
  const over = budgeted > 0 && actual > budgeted;
  const filled = budgeted > 0 ? actual / budgeted : actual > 0 ? 1 : 0;
  return (
    <View style={styles.meter} accessible accessibilityLabel={`${label}: ${dollars(actual)} of ${dollars(budgeted)}${over ? ", over budget" : ""}`}>
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.amount}>
          <Text style={[styles.actual, over && styles.over]}>{dollars(actual)}</Text> of {dollars(budgeted)}
        </Text>
      </View>
      <Bar fraction={filled} over={over} />
      {detail || over ? (
        <View style={styles.row}>
          <Text style={styles.detail}>{detail}</Text>
          {over && <Text style={[styles.detail, styles.over, styles.bold]}>Over budget</Text>}
        </View>
      ) : null}
    </View>
  );
}

/** A progress bar: `fraction` of it filled, red when `over`. */
export function Bar({ fraction, over = false }: { fraction: number; over?: boolean }) {
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(fraction, 1)) * 100}%` }, over && styles.fillOver]} />
    </View>
  );
}

const styles = StyleSheet.create({
  meter: { gap: spacing.xs },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  label: { ...type.body, color: colors.text, flexShrink: 1 },
  amount: { ...type.small, color: colors.muted },
  actual: { fontWeight: "700", color: colors.text },
  over: { color: colors.error },
  bold: { fontWeight: "600" },
  track: { height: 6, borderRadius: radiusPill, backgroundColor: colors.surfaceSunk, overflow: "hidden" },
  fill: { height: 6, backgroundColor: colors.accent },
  fillOver: { backgroundColor: colors.error },
  detail: { ...type.small, color: colors.muted },
});
