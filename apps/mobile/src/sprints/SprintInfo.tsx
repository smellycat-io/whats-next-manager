import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { WORDS } from "life-dashboard-task-rules";
import { colors, radius, spacing, type } from "../theme";

/** The info icon beside a screen's main Sprint heading, as on the web (SPRINTS.md, What a sprint is): a tap shows what a sprint is, with this one's dates; a tap anywhere closes it. */
export function SprintInfo({ sprint }: { sprint: { start: string; end: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="What is a sprint?" onPress={() => setOpen(true)} hitSlop={spacing.sm} style={styles.icon}>
        <Text style={styles.letter}>i</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={() => setOpen(false)}>
          <View style={styles.bubble} accessibilityViewIsModal>
            <Text style={styles.text}>{WORDS.sprintExplained(sprint)}</Text>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  icon: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.muted, alignItems: "center", justifyContent: "center" },
  letter: { ...type.small, color: colors.muted, fontWeight: "700" },
  backdrop: { flex: 1, justifyContent: "center", padding: spacing.lg },
  bubble: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: spacing.lg },
  text: { ...type.body, color: colors.text },
});
