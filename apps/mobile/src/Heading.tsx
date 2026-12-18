import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { splitApostrophes } from "life-dashboard-brand-text";
import { colors, type } from "./theme";

interface HeadingProps {
  /** 1 a screen title, 2 a card title, 3 a heading inside a card. */
  level: 1 | 2 | 3;
  children: string;
  /** On evergreen (the Next card): white text, leaf apostrophes. */
  onBrand?: boolean;
  style?: StyleProp<TextStyle>;
}

const SIZES = { 1: type.display, 2: type.title, 3: type.heading } as const;

/**
 * Every heading on the phone (docs/BRAND.md, The heading apostrophe): its
 * apostrophes take the logo's color, accent on light and leaf on evergreen.
 */
export function Heading({ level, children, onBrand = false, style }: HeadingProps) {
  return (
    <Text accessibilityRole="header" style={[SIZES[level], onBrand ? styles.onBrand : styles.onLight, style]}>
      {splitApostrophes(children).map((run, index) =>
        run.apostrophe ? (
          <Text key={index} style={onBrand ? styles.apostropheOnBrand : styles.apostrophe}>
            {run.text}
          </Text>
        ) : (
          run.text
        ),
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  onLight: { color: colors.text },
  onBrand: { color: colors.brandText },
  apostrophe: { color: colors.accent },
  apostropheOnBrand: { color: colors.signal },
});
