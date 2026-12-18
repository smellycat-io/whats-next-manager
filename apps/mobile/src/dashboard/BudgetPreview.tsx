import { StyleSheet, Text, View } from "react-native";
import type { Budget } from "life-dashboard-shared-types";
import { dollars, mostOver } from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { Meter } from "../budget/Meter";
import { colors, DUE_TONES, spacing, type } from "../theme";
import { Card } from "./Card";

/**
 * The budget card (BUDGETS.md, Dashboards): what's left over so far,
 * income and expenses against their budgets, and the line most over.
 */
export function BudgetPreview({ budget, onOpen }: { budget: Budget; onOpen: () => void }) {
  const { income, expense } = budget.total;
  const left = income.actual - expense.actual;
  const over = mostOver(budget.placed);
  return (
    <Card title="Budget" link={{ label: "Open budget", onPress: onOpen }}>
      <View>
        <Text style={[styles.left, left < 0 && styles.over]}>{dollars(left)}</Text>
        <Text style={styles.small}>Left over so far</Text>
      </View>
      <Meter label="Income" actual={income.actual} budgeted={income.budgeted} />
      <Meter label="Expenses" actual={expense.actual} budgeted={expense.budgeted} />
      {over && (
        <View style={styles.overLine}>
          <Badge label="Over" tone={DUE_TONES.overdue} />
          <Text style={styles.small}>
            {over.category}, by {dollars((over.actual ?? 0) - over.budgeted)}
          </Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  left: { ...type.title, color: colors.text },
  over: { color: colors.error },
  small: { ...type.small, color: colors.muted },
  overLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
});
