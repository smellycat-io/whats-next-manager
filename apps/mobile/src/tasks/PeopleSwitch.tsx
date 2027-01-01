import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import type { PersonChoice } from "life-dashboard-task-rules";
import { colors, spacing, type } from "../theme";

interface PeopleSwitchProps {
  /** Everyone first, then each person. */
  choices: PersonChoice[];
  value: string;
  onChange: (id: string) => void;
  /** What the chips choose by, for screen readers: "Lead". */
  label?: string;
}

/** Everyone, then each person, one tap each (LIST.md, People switch): a List, Kanban or the sprint calendar by Lead. */
export function PeopleSwitch({ choices, value, onChange, label = "Whose tasks" }: PeopleSwitchProps) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people} accessibilityLabel={label}>
      {choices.map((choice) => {
        const on = choice.id === value;
        return (
          <Pressable key={choice.id || "everyone"} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(choice.id)} style={[styles.person, on && styles.personOn]}>
            <Text style={[styles.personLabel, on && styles.personLabelOn]}>{choice.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  people: { gap: spacing.sm },
  person: { height: 32, paddingHorizontal: spacing.md, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: "center" },
  personOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  personLabel: { ...type.small, color: colors.text },
  personLabelOn: { color: colors.accentText, fontWeight: "600" },
});
