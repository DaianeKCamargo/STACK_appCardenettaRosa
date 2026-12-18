import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { DashboardScreen } from './DashboardScreen';
import { IncomesScreen } from './IncomesScreen';
import { ExpensesScreen } from './ExpensesScreen';
import { InvestmentsScreen } from './InvestmentsScreen';
import { SettingsScreen } from './SettingsScreen';

type TabKey = 'home' | 'incomes' | 'expenses' | 'investments' | 'settings';

interface TabConfig {
  key: TabKey;
  label: string;
  icon: React.ComponentProps<typeof FontAwesome>['name'];
}

interface MainShellProps {
  userId: string;
}

const ALL_TABS: TabConfig[] = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'incomes', label: 'Receita', icon: 'usd' },
  { key: 'expenses', label: 'Despesas', icon: 'credit-card' },
  { key: 'investments', label: 'Investir', icon: 'line-chart' },
  { key: 'settings', label: 'Ajustes', icon: 'gears' },
];

export function MainShell({ userId }: MainShellProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [hasInvestments, setHasInvestments] = useState(true);

  async function loadProfileFlags() {
    const { data } = await supabase
      .from('profiles')
      .select('has_investments')
      .eq('id', userId)
      .single();

    if (data) {
      const enabled = Boolean(data.has_investments);
      setHasInvestments(enabled);
      if (!enabled && activeTab === 'investments') {
        setActiveTab('home');
      }
    }
  }

  useEffect(() => {
    loadProfileFlags();
  }, [userId]);

  const visibleTabs = ALL_TABS.filter((t) =>
    t.key === 'investments' ? hasInvestments : true
  );

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        {activeTab === 'home' && (
          <DashboardScreen
            userId={userId}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'incomes' && <IncomesScreen userId={userId} />}
        {activeTab === 'expenses' && <ExpensesScreen userId={userId} />}
        {activeTab === 'investments' && <InvestmentsScreen userId={userId} />}
        {activeTab === 'settings' && (
          <SettingsScreen
            userId={userId}
            onProfileUpdated={loadProfileFlags}
          />
        )}
      </View>

      {/* Barra de navegação inferior retrô com 5 abas */}
      <View style={styles.tabBar}>
        {visibleTabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={[styles.tabItem, isActive && styles.tabItemActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <FontAwesome
                name={tab.icon}
                size={18}
                color={isActive ? COLORS.ink : COLORS.inkMuted}
              />
              <Text
                style={[styles.tabLabel, isActive && styles.tabLabelActive]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: BORDERS.width,
    borderTopColor: COLORS.ink,
    paddingVertical: 8,
    paddingHorizontal: 6,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderWidth: BORDERS.width,
    borderColor: 'transparent',
    borderRadius: BORDERS.radius,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tabItemActive: {
    backgroundColor: COLORS.accentPinkSoft,
    borderColor: COLORS.ink,
  },
  tabLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    color: COLORS.inkMuted,
  },
  tabLabelActive: {
    color: COLORS.ink,
  },
});