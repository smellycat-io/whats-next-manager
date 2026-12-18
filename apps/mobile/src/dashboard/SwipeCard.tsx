import { type ReactNode, useRef, useState } from "react";
import { FlatList, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radiusPill, spacing } from "../theme";
import { Card } from "./Card";

interface SwipeCardProps<T> {
  /** What the card holds, shown under each list's name: "Two-week sprint". */
  what: string;
  pages: T[];
  keyOf: (page: T) => string;
  titleOf: (page: T) => string;
  renderPage: (page: T) => ReactNode;
}

/**
 * A card of lists to swipe between, with arrows as well and dots below,
 * like the to-dos' swipe lists (SwipeLists.tsx). The sprint and the open
 * questions use it.
 */
export function SwipeCard<T>({ what, pages, keyOf, titleOf, renderPage }: SwipeCardProps<T>) {
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState(0);
  const list = useRef<FlatList<T>>(null);
  const current = Math.min(at, pages.length - 1);

  function go(index: number) {
    list.current?.scrollToOffset({ offset: index * width, animated: true });
    setAt(index);
  }

  function settled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (width > 0) setAt(Math.round(event.nativeEvent.contentOffset.x / width));
  }

  const arrow = (label: string, symbol: string, to: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={to < 0 || to >= pages.length}
      onPress={() => go(to)}
      style={({ pressed }) => [styles.arrow, (to < 0 || to >= pages.length) && styles.dimmed, pressed && styles.pressed]}
    >
      <Text style={styles.arrowText}>{symbol}</Text>
    </Pressable>
  );

  return (
    <Card
      title={titleOf(pages[current])}
      sub={`${what} · ${current + 1} of ${pages.length}`}
      right={
        pages.length > 1 ? (
          <View style={styles.arrows}>
            {arrow("Previous list", "‹", current - 1)}
            {arrow("Next list", "›", current + 1)}
          </View>
        ) : undefined
      }
    >
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && (
          <FlatList
            ref={list}
            data={pages}
            keyExtractor={keyOf}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={settled}
            getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
            renderItem={({ item }) => <View style={{ width }}>{renderPage(item)}</View>}
          />
        )}
      </View>
      {pages.length > 1 && (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {pages.map((page, index) => (
            <View key={keyOf(page)} style={[styles.dot, index === current && styles.dotOn]} />
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  arrows: { flexDirection: "row", gap: spacing.sm },
  arrow: { width: 36, height: 36, borderRadius: radiusPill, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  arrowText: { fontSize: 20, lineHeight: 22, color: colors.text },
  dimmed: { opacity: 0.35 },
  pressed: { backgroundColor: colors.surfaceSunk },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { width: 18, backgroundColor: colors.accent },
});
