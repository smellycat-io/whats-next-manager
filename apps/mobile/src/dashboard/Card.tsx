import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, type } from "../theme";
import { Heading } from "../Heading";
import { TextLink } from "../TextLink";

interface CardProps {
  title: string;
  sub?: string;
  /** A link at the top right, like "Open budget". */
  link?: { label: string; onPress: () => void };
  /** Anything else at the top right, like the arrows. */
  right?: ReactNode;
  children: ReactNode;
}

/** One dashboard card: a title, an optional line under it, and its body. */
export function Card({ title, sub, link, right, children }: CardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titles}>
          <Heading level={2} style={styles.title}>
            {title}
          </Heading>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        </View>
        {link && <TextLink label={link.label} onPress={link.onPress} />}
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  titles: { flex: 1 },
  title: { ...type.heading, color: colors.text },
  sub: { ...type.small, color: colors.muted },
});
