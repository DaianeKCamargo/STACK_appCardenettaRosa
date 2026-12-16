import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';

interface RetroCardProps {
  headerLabel: string;
  headerBg?: string;
  headerTextColor?: string;
  title?: string;
  footerLeft?: string;
  footerRight?: string;
  activeShadow?: boolean;
  style?: ViewStyle;
  children?: React.ReactNode;
}

export function RetroCard({
  headerLabel,
  headerBg = COLORS.accentLilac,
  headerTextColor = COLORS.ink,
  title,
  footerLeft,
  footerRight,
  activeShadow = false,
  style,
  children,
}: RetroCardProps) {
  return (
    <View style={[styles.wrapper, style]}>
      {activeShadow && <View style={styles.hardShadow} />}
      <View style={styles.card}>
        <View style={[styles.headerStrip, { backgroundColor: headerBg }]}>
          <Text style={[styles.headerText, { color: headerTextColor }]}>
            {headerLabel}
          </Text>
        </View>

        <View style={styles.body}>
          {title && <Text style={styles.title}>{title}</Text>}
          {children}

          {(footerLeft || footerRight) && (
            <View style={styles.footer}>
              <Text style={styles.footerText}>{footerLeft}</Text>
              <Text style={styles.footerBold}>{footerRight}</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    marginBottom: 16,
  },
  hardShadow: {
    position: 'absolute',
    top: BORDERS.shadowOffset,
    left: -BORDERS.shadowOffset,
    right: BORDERS.shadowOffset,
    bottom: -BORDERS.shadowOffset,
    backgroundColor: COLORS.ink,
    borderRadius: BORDERS.radius,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    overflow: 'hidden',
  },
  headerStrip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderBottomWidth: BORDERS.width,
    borderBottomColor: COLORS.ink,
  },
  headerText: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    letterSpacing: 0.5,
  },
  body: {
    padding: 14,
  },
  title: {
    fontFamily: FONTS.heading,
    fontSize: 20,
    color: COLORS.ink,
    marginBottom: 8,
  },
  footer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderStyle: 'dotted',
    borderTopColor: COLORS.inkMuted,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: COLORS.inkMuted,
  },
  footerBold: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: COLORS.ink,
  },
});