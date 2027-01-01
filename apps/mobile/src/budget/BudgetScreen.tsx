import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import type { BudgetLineKind, PlacedBudgetLine } from "life-dashboard-shared-types";
import { budgetScopes, type BudgetScopeChoice, dollars, type TaskDirectory } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { Button } from "../Button";
import { Card } from "../dashboard/Card";
import { useBudget } from "../dashboard/useBudget";
import { Pill } from "../Pill";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { colors, radius, spacing, type } from "../theme";
import { Bar, Meter } from "./Meter";
import { Heading } from "../Heading";

/** What the Budget screen covers: everything (null), or one Workspace, project or Area. */
export type BudgetScope = BudgetScopeChoice["scope"] | null;

interface BudgetScreenProps {
  scope: BudgetScope;
  directory: TaskDirectory;
  onScope: (scope: BudgetScope) => void;
}

/**
 * The Budget tab (BUDGETS.md, Budget page): scope chips, what's left over,
 * income and expenses, Add a line, and every line against its budget.
 */
export function BudgetScreen({ scope, directory, onScope }: BudgetScreenProps) {
  const choices = budgetScopes(directory);
  const chosen = scope ? choices.find((choice) => choice.scope.kind === scope.kind && choice.scope.id === scope.id) : undefined;
  const { budget, error, reload } = useBudget(scope ?? { kind: "home", id: "me" });
  const [adding, setAdding] = useState(false);
  // A line added on Everything goes to the first space the person can edit, unless they pick another.
  const editable = scope ? (chosen?.canEdit ? [chosen] : []) : choices.filter((choice) => choice.canEdit);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.above}>{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</Text>
        <Heading level={1} style={styles.title}>
          Budget
        </Heading>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Pill label="Everything" on={scope === null} onPress={() => onScope(null)} />
        {choices.map((choice) => (
          <Pill key={`${choice.scope.kind}/${choice.scope.id}`} label={choice.name} on={chosen === choice} onPress={() => onScope(choice.scope)} />
        ))}
      </ScrollView>
      {error && <StatusMessage text={error} error />}
      {!budget ? (
        !error && <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>Left over</Text>
            <Text style={[styles.figure, budget.total.income.actual < budget.total.expense.actual && styles.over]}>{dollars(budget.total.income.actual - budget.total.expense.actual)}</Text>
            <Text style={styles.small}>{dollars(budget.total.income.budgeted - budget.total.expense.budgeted)} budgeted</Text>
          </View>
          <View style={styles.pair}>
            <Tile label="Income" amounts={budget.total.income} />
            <Tile label="Expenses" amounts={budget.total.expense} />
          </View>
          {editable.length > 0 && (adding ? <NewLine choices={editable} onAdded={() => {
                  setAdding(false);
                  void reload();
                }} onCancel={() => setAdding(false)} /> : <Button label="Add a line" onPress={() => setAdding(true)} />)}
          <Lines title="Income" lines={budget.placed.filter((line) => line.kind === "income")} />
          <Lines title="Expenses" lines={budget.placed.filter((line) => line.kind === "expense")} />
        </>
      )}
    </ScrollView>
  );
}

function Tile({ label, amounts }: { label: string; amounts: { budgeted: number; actual: number } }) {
  return (
    <View style={[styles.tile, styles.half]}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.figure}>{dollars(amounts.actual)}</Text>
      <Bar fraction={amounts.budgeted ? amounts.actual / amounts.budgeted : 0} />
      <Text style={styles.small}>{dollars(amounts.budgeted)} budgeted</Text>
    </View>
  );
}

function Lines({ title, lines }: { title: string; lines: PlacedBudgetLine[] }) {
  return (
    <Card title={title}>
      {lines.length === 0 && <Text style={styles.small}>No {title.toLowerCase()} lines yet.</Text>}
      {lines.map((line, index) => (
        <View key={`${line.where.kind}/${line.where.id}/${line.taskId ?? line.category}/${index}`} style={styles.line}>
          <Meter label={line.category} actual={line.actual ?? 0} budgeted={line.budgeted} detail={line.where.name} />
        </View>
      ))}
    </Card>
  );
}

/** One new line: income or expense, its category, budgeted amount, and (on Everything) where it goes. */
function NewLine({ choices, onAdded, onCancel }: { choices: BudgetScopeChoice[]; onAdded: () => void; onCancel: () => void }) {
  const { api } = useServices();
  const [kind, setKind] = useState<BudgetLineKind>("expense");
  const [category, setCategory] = useState("");
  const [budgeted, setBudgeted] = useState("");
  const [where, setWhere] = useState(choices[0]);
  const [error, setError] = useState<string | null>(null);
  const amount = Number(budgeted.replace(/[$,\s]/g, ""));
  const ready = category.trim() !== "" && budgeted.trim() !== "" && Number.isFinite(amount) && amount >= 0;

  async function add() {
    try {
      await api.addBudgetLine(where.scope, { kind, category: category.trim(), budgeted: amount });
      onAdded();
    } catch (addError) {
      setError(`Couldn't add the line: ${messageOf(addError)}`);
    }
  }

  return (
    <Card title="Add a line">
      <View style={styles.row}>
        <Pill label="Income" on={kind === "income"} onPress={() => setKind("income")} />
        <Pill label="Expense" on={kind === "expense"} onPress={() => setKind("expense")} />
      </View>
      <TextField accessibilityLabel="Category" placeholder="Category, e.g. Venue or Grant" value={category} onChangeText={setCategory} />
      <TextField accessibilityLabel="Budgeted amount" placeholder="$ Budgeted" keyboardType="decimal-pad" value={budgeted} onChangeText={setBudgeted} />
      {choices.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {choices.map((choice) => (
            <Pill key={`${choice.scope.kind}/${choice.scope.id}`} label={choice.name} on={where === choice} onPress={() => setWhere(choice)} />
          ))}
        </ScrollView>
      )}
      {error && <StatusMessage text={error} error />}
      <Button label="Add line" disabled={!ready} onPress={() => void add()} />
      <Button label="Cancel" quiet onPress={onCancel} />
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  header: { paddingHorizontal: spacing.xs },
  above: { ...type.small, color: colors.muted },
  title: { ...type.display, color: colors.text },
  chips: { gap: spacing.sm },
  row: { flexDirection: "row", gap: spacing.sm },
  pair: { flexDirection: "row", gap: spacing.md },
  tile: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: spacing.lg, gap: spacing.xs },
  half: { flex: 1 },
  tileLabel: { ...type.label, color: colors.text },
  figure: { ...type.title, color: colors.text },
  over: { color: colors.error },
  small: { ...type.small, color: colors.muted },
  line: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
});
