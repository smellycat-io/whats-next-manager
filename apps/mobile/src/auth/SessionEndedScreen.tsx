import { StyleSheet, View } from "react-native";
import { SESSION_ENDED_MESSAGE } from "life-dashboard-api-client";
import { Button } from "../Button";
import { Heading } from "../Heading";
import { colors, spacing } from "../theme";

/** Shown in place of the app once a call finds the person's sign-in can't be renewed. */
export function SessionEndedScreen({ onSignIn }: { onSignIn: () => void }) {
  return (
    <View style={styles.screen}>
      <Heading level={1} style={styles.title}>{SESSION_ENDED_MESSAGE}</Heading>
      <Button label="Sign in" onPress={onSignIn} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  title: { fontSize: 22, fontWeight: "700", color: colors.text },
});
