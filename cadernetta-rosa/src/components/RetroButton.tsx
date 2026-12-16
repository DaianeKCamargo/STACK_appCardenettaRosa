import React from 'react';
import { Pressable, Text, StyleSheet, View } from 'react-native';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';

interface RetroButtonProps {
  label: string;
  onPress: () => void;
  bg?: string;
}

export function RetroButton({
  label,
  onPress,
  bg = COLORS.accentYellow,
}: RetroButtonProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.shadow} />
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: bg },
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.text}>{label}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    marginVertical: 6,
  },
  shadow: {
    position: 'absolute',
    top: 3,
    left: -3,
    right: 3,
    bottom: -3,
    backgroundColor: COLORS.ink,
    borderRadius: BORDERS.radius,
  },
  button: {
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  pressed: {
    transform: [{ translateX: -2 }, { translateY: 2 }],
  },
  text: {
    fontFamily: FONTS.monoBold,
    fontSize: 14,
    color: COLORS.ink,
  },
});