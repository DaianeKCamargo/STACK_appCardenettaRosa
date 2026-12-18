import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  Switch,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

interface ItemRow {
  id: string;
  name: string;
  has_dedicated_control?: boolean;
}

type SectionKey = 'banks' | 'income_sources' | 'expense_categories';

interface SettingsScreenProps {
  userId: string;
  onProfileUpdated: () => void;
}

export function SettingsScreen({ userId, onProfileUpdated }: SettingsScreenProps) {
  const [section, setSection] = useState<SectionKey>('expense_categories');
  const [items, setItems] = useState<ItemRow[]>([]);
  const [nameInput, setNameInput] = useState('');
  const [dedicated, setDedicated] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hasInvestments, setHasInvestments] = useState(false);

  async function fetchItems() {
    const { data, error } = await supabase
      .from(section)
      .select(section === 'expense_categories' ? 'id, name, has_dedicated_control' : 'id, name')
      .eq('user_id', userId)
      .order('name');
    if (!error && data) setItems(data as unknown as ItemRow[]);
  }

  async function fetchProfile() {
    const { data } = await supabase
      .from('profiles')
      .select('has_investments')
      .eq('id', userId)
      .single();
    if (data) setHasInvestments(Boolean(data.has_investments));
  }

  useEffect(() => {
    setEditingId(null);
    setNameInput('');
    setDedicated(false);
    fetchItems();
  }, [section]);

  useEffect(() => {
    fetchProfile();
  }, []);

  async function handleSave() {
    const trimmed = nameInput.trim();
    if (!trimmed) return Alert.alert('Atenção', 'Digite um nome.');

    const payload: any = { name: trimmed };
    if (section === 'expense_categories') {
      payload.has_dedicated_control = dedicated;
    }

    if (editingId) {
      const { error } = await supabase.from(section).update(payload).eq('id', editingId);
      if (error) return Alert.alert('Erro ao editar', error.message);
    } else {
      const { error } = await supabase
        .from(section)
        .insert({ ...payload, user_id: userId });
      if (error) return Alert.alert('Erro ao adicionar', error.message);
    }

    setNameInput('');
    setDedicated(false);
    setEditingId(null);
    fetchItems();
  }

  function startEdit(item: ItemRow) {
    setEditingId(item.id);
    setNameInput(item.name);
    setDedicated(Boolean(item.has_dedicated_control));
  }

  function confirmDelete(item: ItemRow) {
    Alert.alert(
      'Excluir item',
      `Deseja excluir "${item.name}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.from(section).delete().eq('id', item.id);
            if (error) {
              return Alert.alert(
                'Não foi possível excluir',
                'Este item pode já estar vinculado a algum lançamento.'
              );
            }
            fetchItems();
          },
        },
      ]
    );
  }

  async function toggleInvestments(val: boolean) {
    setHasInvestments(val);
    await supabase.from('profiles').update({ has_investments: val }).eq('id', userId);
    onProfileUpdated();
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>CADERNETTA ROSA // AJUSTES</Text>

      {/* Seletor de seção */}
      <View style={styles.pillsRow}>
        {[
          { key: 'expense_categories', label: 'Categorias' },
          { key: 'banks', label: 'Bancos' },
          { key: 'income_sources', label: 'Rendas' },
        ].map((opt) => (
          <Pressable
            key={opt.key}
            style={[styles.pill, section === opt.key && styles.pillActive]}
            onPress={() => setSection(opt.key as SectionKey)}
          >
            <Text style={styles.pillText}>{opt.label}</Text>
          </Pressable>
        ))}
      </View>

      <RetroCard
        headerLabel={editingId ? 'Editar registro' : 'Novo registro'}
        headerBg={COLORS.accentPink}
        title={
          section === 'expense_categories'
            ? 'Categorias de Despesa'
            : section === 'banks'
            ? 'Bancos e Carteiras'
            : 'Origens de Renda'
        }
        activeShadow
      >
        <RetroInput
          label="NOME"
          placeholder="Digite o nome..."
          value={nameInput}
          onChangeText={setNameInput}
        />

        {section === 'expense_categories' && (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Aba dedicada para esta categoria</Text>
            <Switch
              value={dedicated}
              onValueChange={setDedicated}
              trackColor={{ false: '#CCC', true: COLORS.accentPink }}
            />
          </View>
        )}

        <View style={styles.btnRow}>
          <RetroButton
            label={editingId ? 'SALVAR ALTERAÇÃO' : '+ ADICIONAR'}
            onPress={handleSave}
            bg={COLORS.accentLime}
          />
          {editingId && (
            <RetroButton
              label="CANCELAR"
              onPress={() => {
                setEditingId(null);
                setNameInput('');
                setDedicated(false);
              }}
              bg={COLORS.surface}
            />
          )}
        </View>

        <View style={styles.listCol}>
          {items.map((item) => (
            <View key={item.id} style={styles.rowCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{item.name}</Text>
                {section === 'expense_categories' && item.has_dedicated_control && (
                  <Text style={styles.badge}>★ ABA DEDICADA</Text>
                )}
              </View>
              <View style={styles.actions}>
                <Pressable onPress={() => startEdit(item)}>
                  <Text style={styles.editText}>Editar</Text>
                </Pressable>
                <Pressable onPress={() => confirmDelete(item)}>
                  <Text style={styles.delText}>Excluir</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      </RetroCard>

      <View style={{ marginTop: 18 }}>
        <RetroCard headerLabel="Preferências" headerBg={COLORS.ink} headerTextColor={COLORS.white} title="Conta">
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Exibir aba de Investimentos</Text>
            <Switch
              value={hasInvestments}
              onValueChange={toggleInvestments}
              trackColor={{ false: '#CCC', true: COLORS.accentPink }}
            />
          </View>
          <RetroButton
            label="SAIR DA CONTA"
            onPress={() => supabase.auth.signOut()}
            bg={COLORS.accentPinkSoft}
          />
        </RetroCard>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 18, paddingBottom: 36 },
  brand: { fontFamily: FONTS.monoBold, fontSize: 13, color: COLORS.ink, marginBottom: 12 },
  pillsRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  pill: {
    flex: 1,
    paddingVertical: 8,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
  },
  pillActive: { backgroundColor: COLORS.accentPinkSoft },
  pillText: { fontFamily: FONTS.monoBold, fontSize: 12, color: COLORS.ink },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  switchLabel: { fontFamily: FONTS.bodySemiBold, fontSize: 13, color: COLORS.ink },
  btnRow: { gap: 8 },
  listCol: { marginTop: 16, gap: 8 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 10,
  },
  rowTitle: { fontFamily: FONTS.monoBold, fontSize: 13, color: COLORS.ink },
  badge: { fontFamily: FONTS.monoBold, fontSize: 10, color: COLORS.accentPink, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 12 },
  editText: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.accentBlue },
  delText: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.accentRed },
});