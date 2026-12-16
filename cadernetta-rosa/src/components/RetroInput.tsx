import React from 'react';
import { View, Text, TextInput, StyleSheet, TextInputProps } from 'react-native';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';

interface RetroInputProps extends TextInputProps {
  label: string;
  rightAccessory?: React.ReactNode;
}

export function RetroInput({ label, style, rightAccessory, ...props }: RetroInputProps) {
  const input = (
    <TextInput
      placeholderTextColor={COLORS.inkMuted}
      style={[
        styles.input,
        rightAccessory ? styles.inputWithRightAccessory : undefined,
        style,
      ]}
      {...props}
    />
  );

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      {rightAccessory ? (
        <View style={styles.inputWrapper}>
          {input}
          <View style={styles.rightAccessory}>{rightAccessory}</View>
        </View>
      ) : (
        input
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 12,
  },
  label: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: COLORS.ink,
    marginBottom: 4,
  },
  input: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.ink,
  },
  inputWithRightAccessory: {
    paddingRight: 52,
  },
  inputWrapper: {
    position: 'relative',
  },
  rightAccessory: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});