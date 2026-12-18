import { ScrollView, StyleSheet, Text, View } from "react-native";
import { BUDGET_PLANS } from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { Card } from "../dashboard/Card";
import { colors, spacing, type } from "../theme";
import { Heading } from "../Heading";

/** The Budget tab while budgets are in preview. */
export function BudgetComingSoon() {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.above}>{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</Text>
        <Heading level={1} style={styles.title}>
          Budget
        </Heading>
      </View>
      <Card title="Budgets are on the way" sub="We’re still building budgets. Here’s what they’ll do." right={<Badge label="Coming soon" />}>
        {BUDGET_PLANS.map(({ name, about }) => (
          <View key={name} style={styles.plan}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.small}>{about}</Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

/** A dashboard's Budget card while budgets are in preview. */
export function BudgetComingSoonCard({ onOpen }: { onOpen: () => void }) {
  return (
    <Card title="Budget" link={{ label: "See what’s coming", onPress: onOpen }} right={<Badge label="Coming soon" />}>
      <View style={styles.callout}>
        <Text style={styles.name}>Budgets are on the way</Text>
        <Text style={styles.small}>Track what you expect to earn and spend, and see what’s left over.</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  header: { paddingHorizontal: spacing.xs },
  above: { ...type.small, color: colors.muted },
  title: { ...type.display, color: colors.text },
  plan: { gap: 2, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  name: { ...type.body, fontWeight: "600", color: colors.text },
  small: { ...type.small, color: colors.muted },
  callout: { gap: spacing.xs, padding: spacing.md, borderRadius: 8, backgroundColor: colors.surfaceSunk },
});
