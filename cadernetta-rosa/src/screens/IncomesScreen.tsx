import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  Modal,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

type EntryMethod = 'cash' | 'account';
type FilterType = 'date' | 'month' | 'source' | 'method';

interface SelectedFilter {
  type: FilterType;
  value: string;
}

interface NamedItem {
  id: string;
  name: string;
}

interface IncomeRow {
  id: string;
  bank_id: string | null;
  source_id: string;
  amount_cents: number;
  description: string | null;
  received_date: string; // YYYY-MM-DD
}

interface IncomesScreenProps {
  userId: string;
}

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function parseCents(text: string) {
  const normalized = text.replace(/[^\d.,]/g, '').replace(',', '.');
  const val = parseFloat(normalized);
  return isNaN(val) ? 0 : Math.round(val * 100);
}

function todayBR() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function brToISO(br: string): string | null {
  const match = br.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  return `${yyyy}-${mm}-${dd}`;
}

function isoToBR(iso: string) {
  const [yyyy, mm, dd] = iso.split('-');
  return `${dd}/${mm}/${yyyy}`;
}

function RetroDropdown({
  label,
  valueLabel,
  placeholder,
  options,
  onSelect,
}: {
  label: string;
  valueLabel: string;
  placeholder: string;
  options: { key: string; label: string }[];
  onSelect: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable style={styles.dropdownBtn} onPress={() => setOpen(true)}>
        <Text
          style={[
            styles.dropdownText,
            !valueLabel && { color: COLORS.inkMuted },
          ]}
        >
          {valueLabel || placeholder}
        </Text>
        <FontAwesome name="chevron-down" size={12} color={COLORS.ink} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade">
        <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)}>
          <View style={styles.dropdownModal}>
            <Text style={styles.dropdownModalTitle}>{label}</Text>
            <ScrollView style={{ maxHeight: 260 }}>
              {options.length === 0 ? (
                <Text style={styles.emptyOpt}>Nenhuma opção disponível.</Text>
              ) : (
                options.map((opt) => (
                  <Pressable
                    key={opt.key}
                    style={styles.dropdownOption}
                    onPress={() => {
                      onSelect(opt.key);
                      setOpen(false);
                    }}
                  >
                    <Text style={styles.dropdownOptionText}>{opt.label}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const FILTER_TYPE_OPTIONS: { key: FilterType; label: string }[] = [
  { key: 'date', label: 'Por Dia' },
  { key: 'month', label: 'Por Mês' },
  { key: 'source', label: 'Por Origem' },
  { key: 'method', label: 'Por Forma de entrada' },
];

const FILTER_TYPE_LABELS: Record<FilterType, string> = {
  date: 'Por Dia',
  month: 'Por Mês',
  source: 'Por Origem',
  method: 'Por Forma de entrada',
};

const FILTER_VALUE_LABELS: Record<FilterType, string> = {
  date: 'SELECIONE O DIA',
  month: 'SELECIONE O MÊS',
  source: 'SELECIONE A ORIGEM',
  method: 'SELECIONE A FORMA',
};

export function IncomesScreen({ userId }: IncomesScreenProps) {
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  const [banks, setBanks] = useState<NamedItem[]>([]);
  const [sources, setSources] = useState<NamedItem[]>([]);
  const [incomes, setIncomes] = useState<IncomeRow[]>([]);
  const [saving, setSaving] = useState(false);

  // Formulário / Edição
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateInput, setDateInput] = useState(todayBR());
  const [amountInput, setAmountInput] = useState('');
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [entryMethod, setEntryMethod] = useState<EntryMethod>('cash');
  const [selectedBankId, setSelectedBankId] = useState('');

  const [selectedFilters, setSelectedFilters] = useState<SelectedFilter[]>([]);

  async function loadAll() {
    const [bRes, sRes, iRes] = await Promise.all([
      supabase.from('banks').select('id, name').eq('user_id', userId).order('name'),
      supabase.from('income_sources').select('id, name').eq('user_id', userId).order('name'),
      supabase
        .from('incomes')
        .select('*')
        .eq('user_id', userId)
        .order('received_date', { ascending: false }),
    ]);

    if (bRes.data) setBanks(bRes.data);
    if (sRes.data) setSources(sRes.data);
    if (iRes.data) setIncomes(iRes.data);
  }

  useEffect(() => {
    loadAll();
  }, [userId]);

  const sourceMap = useMemo(() => {
    const m = new Map<string, string>();
    sources.forEach((s) => m.set(s.id, s.name));
    return m;
  }, [sources]);

  const bankMap = useMemo(() => {
    const m = new Map<string, string>();
    banks.forEach((b) => m.set(b.id, b.name));
    return m;
  }, [banks]);

  const filterOptions = useMemo<Record<FilterType, { key: string; label: string }[]>>(() => {
    const uniqueMonths = Array.from(
      new Set(incomes.map((income) => income.received_date.slice(0, 7)))
    ).sort((a, b) => (a < b ? 1 : -1));

    return {
      date: Array.from(new Set(incomes.map((income) => income.received_date)))
        .sort((a, b) => (a < b ? 1 : -1))
        .map((iso) => ({ key: iso, label: isoToBR(iso) })),
      month: uniqueMonths.map((month) => {
        const [year, monthNumber] = month.split('-').map(Number);
        return {
          key: month,
          label: new Date(year, monthNumber - 1, 1).toLocaleDateString('pt-BR', {
            month: 'long',
            year: 'numeric',
          }),
        };
      }),
      source: sources.map((source) => ({ key: source.id, label: source.name })),
      method: [
        { key: 'cash', label: 'Dinheiro' },
        { key: 'account_all', label: 'Conta (Todos os bancos)' },
        ...banks.map((bank) => ({ key: `bank:${bank.id}`, label: `Conta • ${bank.name}` })),
      ],
    };
  }, [incomes, sources, banks]);

  const availableFilterOptions = FILTER_TYPE_OPTIONS.filter(
    ({ key }) => !selectedFilters.some((filter) => filter.type === key)
  );

  const filteredIncomes = useMemo(() => {
    if (selectedFilters.length === 0) return incomes;

    return incomes.filter((income) =>
      selectedFilters.every(({ type, value }) => {
        if (!value) return true;
        if (type === 'date') return income.received_date === value;
        if (type === 'month') return income.received_date.startsWith(value);
        if (type === 'source') return income.source_id === value;
        if (value === 'cash') return !income.bank_id;
        if (value === 'account_all') return Boolean(income.bank_id);
        if (value.startsWith('bank:')) return income.bank_id === value.slice('bank:'.length);
        return true;
      })
    );
  }, [incomes, selectedFilters]);

  const filteredTotal = useMemo(() => {
    return filteredIncomes.reduce((sum, item) => sum + Number(item.amount_cents), 0);
  }, [filteredIncomes]);

  function resetForm() {
    setEditingId(null);
    setDateInput(todayBR());
    setAmountInput('');
    setSelectedSourceId('');
    setEntryMethod('cash');
    setSelectedBankId('');
  }

  function startEdit(inc: IncomeRow) {
    setEditingId(inc.id);
    setDateInput(isoToBR(inc.received_date));
    setAmountInput((Number(inc.amount_cents) / 100).toFixed(2).replace('.', ','));
    setSelectedSourceId(inc.source_id);
    if (inc.bank_id) {
      setEntryMethod('account');
      setSelectedBankId(inc.bank_id);
    } else {
      setEntryMethod('cash');
      setSelectedBankId('');
    }
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function handleSaveIncome() {
    const isoDate = brToISO(dateInput);
    if (!isoDate) {
      return Alert.alert('Data inválida', 'Use o formato DD/MM/AAAA.');
    }

    const cents = parseCents(amountInput);
    if (cents <= 0) {
      return Alert.alert('Valor inválido', 'Informe um valor maior que zero.');
    }

    if (!selectedSourceId) {
      return Alert.alert('Origem obrigatória', 'Selecione uma origem de entrada.');
    }

    if (entryMethod === 'account' && !selectedBankId) {
      return Alert.alert('Banco obrigatório', 'Selecione em qual banco a entrada caiu.');
    }

    setSaving(true);
    try {
      const sourceName = sourceMap.get(selectedSourceId) || 'Entrada';
      const payload = {
        source_id: selectedSourceId,
        bank_id: entryMethod === 'account' ? selectedBankId : null,
        amount_cents: cents,
        description: sourceName,
        received_date: isoDate,
      };

      if (editingId) {
        const { error } = await supabase
          .from('incomes')
          .update(payload)
          .eq('id', editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('incomes')
          .insert({ ...payload, user_id: userId });
        if (error) throw error;
      }

      resetForm();
      loadAll();
    } catch (err: any) {
      Alert.alert('Erro ao salvar', err.message);
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(item: IncomeRow) {
    Alert.alert('Excluir entrada', 'Deseja remover esta receita do histórico?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('incomes').delete().eq('id', item.id);
          if (error) return Alert.alert('Erro', error.message);
          if (editingId === item.id) resetForm();
          loadAll();
        },
      },
    ]);
  }

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.brand}>CADERNETTA ROSA // RECEITAS</Text>

      {/* Formulário: Adicionar / Editar Entrada */}
      <RetroCard
        headerLabel={editingId ? 'Editando receita' : 'Nova receita'}
        headerBg={editingId ? COLORS.accentYellow : COLORS.accentLime}
        title={editingId ? 'Editar entrada' : 'Adicionar entrada'}
        activeShadow
      >
        <RetroInput
          label="DATA (DD/MM/AAAA)"
          placeholder="18/12/2026"
          value={dateInput}
          onChangeText={setDateInput}
        />

        <RetroInput
          label="VALOR (R$)"
          placeholder="0,00"
          keyboardType="decimal-pad"
          value={amountInput}
          onChangeText={setAmountInput}
        />

        <RetroDropdown
          label="ORIGEM"
          placeholder="Selecione a origem..."
          valueLabel={selectedSourceId ? sourceMap.get(selectedSourceId) || '' : ''}
          options={sources.map((s) => ({ key: s.id, label: s.name }))}
          onSelect={(key) => setSelectedSourceId(key)}
        />

        <RetroDropdown
          label="FORMA DE ENTRADA"
          placeholder="Selecione..."
          valueLabel={entryMethod === 'cash' ? 'Dinheiro' : 'Conta'}
          options={[
            { key: 'cash', label: 'Dinheiro' },
            { key: 'account', label: 'Conta' },
          ]}
          onSelect={(key) => {
            setEntryMethod(key as EntryMethod);
            if (key === 'cash') setSelectedBankId('');
          }}
        />

        {entryMethod === 'account' && (
          <RetroDropdown
            label="BANCO / CONTA"
            placeholder="Selecione o banco..."
            valueLabel={selectedBankId ? bankMap.get(selectedBankId) || '' : ''}
            options={banks.map((b) => ({ key: b.id, label: b.name }))}
            onSelect={(key) => setSelectedBankId(key)}
          />
        )}

        <View style={{ gap: 8 }}>
          <RetroButton
            label={
              saving
                ? 'SALVANDO...'
                : editingId
                ? 'SALVAR ALTERAÇÕES'
                : '+ SALVAR ENTRADA'
            }
            onPress={handleSaveIncome}
            bg={editingId ? COLORS.accentYellow : COLORS.accentLime}
          />
          {editingId && (
            <RetroButton
              label="CANCELAR EDIÇÃO"
              onPress={resetForm}
              bg={COLORS.surface}
            />
          )}
        </View>
      </RetroCard>

      {/* Filtros do Histórico em modo Dropdown */}
      <View style={styles.historyHeader}>
        <Text style={styles.sectionTitle}>HISTÓRICO ({filteredIncomes.length})</Text>

        {selectedFilters.map((filter) => (
          <View key={filter.type} style={styles.filterCard}>
            <View style={styles.filterCardHeader}>
              <Text style={styles.filterCardTitle}>{FILTER_TYPE_LABELS[filter.type]}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remover filtro ${FILTER_TYPE_LABELS[filter.type]}`}
                style={styles.removeFilterButton}
                onPress={() =>
                  setSelectedFilters((current) =>
                    current.filter((item) => item.type !== filter.type)
                  )
                }
              >
                <FontAwesome name="times" size={14} color={COLORS.accentRed} />
                <Text style={styles.removeFilterText}>Remover</Text>
              </Pressable>
            </View>
            <RetroDropdown
              label={FILTER_VALUE_LABELS[filter.type]}
              placeholder="Escolha uma opção..."
              valueLabel={
                filterOptions[filter.type].find((option) => option.key === filter.value)?.label || ''
              }
              options={filterOptions[filter.type]}
              onSelect={(value) =>
                setSelectedFilters((current) =>
                  current.map((item) =>
                    item.type === filter.type ? { ...item, value } : item
                  )
                )
              }
            />
          </View>
        ))}

        {availableFilterOptions.length > 0 && (
          <RetroDropdown
            label="ADICIONAR FILTRO"
            placeholder="Selecione um filtro..."
            valueLabel=""
            options={availableFilterOptions}
            onSelect={(key) => {
              const type = key as FilterType;
              setSelectedFilters((current) =>
                current.some((filter) => filter.type === type)
                  ? current
                  : [...current, { type, value: '' }]
              );
            }}
          />
        )}

        {/* Card de Total com base no filtro */}
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>
            {selectedFilters.some((filter) => filter.value)
              ? 'TOTAL FILTRADO'
              : 'TOTAL DE ENTRADAS'}
          </Text>
          <Text style={styles.totalValue}>{formatBRL(filteredTotal)}</Text>
        </View>
      </View>

      {/* Legenda de cores */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COLORS.accentLime }]} />
          <Text style={styles.legendText}>Dinheiro</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COLORS.accentBlue }]} />
          <Text style={styles.legendText}>Conta</Text>
        </View>
      </View>

      {/* Lista de Entradas com Editar e Excluir */}
      {filteredIncomes.length === 0 ? (
        <Text style={styles.emptyText}>Nenhuma entrada encontrada.</Text>
      ) : (
        filteredIncomes.map((inc) => {
          const isCash = !inc.bank_id;
          const accentColor = isCash ? COLORS.accentLime : COLORS.accentBlue;
          const sourceName = sourceMap.get(inc.source_id) || inc.description || 'Entrada';
          const methodText = isCash
            ? 'Dinheiro'
            : `Conta • ${bankMap.get(inc.bank_id!) || 'Banco'}`;

          return (
            <View
              key={inc.id}
              style={[styles.txRow, { borderLeftWidth: 6, borderLeftColor: accentColor }]}
            >
              <View style={styles.txTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txTitle}>{sourceName}</Text>
                  <Text style={styles.txMeta}>
                    {isoToBR(inc.received_date)} • {methodText}
                  </Text>
                </View>
                <Text style={[styles.txAmount, { color: accentColor }]}>
                  + {formatBRL(Number(inc.amount_cents))}
                </Text>
              </View>

              <View style={styles.txActions}>
                <Pressable style={styles.actionBtn} onPress={() => startEdit(inc)}>
                  <FontAwesome name="pencil" size={11} color={COLORS.accentBlue} />
                  <Text style={[styles.actionText, { color: COLORS.accentBlue }]}>
                    Editar
                  </Text>
                </Pressable>
                <Pressable style={styles.actionBtn} onPress={() => confirmDelete(inc)}>
                  <FontAwesome name="trash" size={11} color={COLORS.accentRed} />
                  <Text style={[styles.actionText, { color: COLORS.accentRed }]}>
                    Excluir
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 18, paddingTop: 36, paddingBottom: 40 },
  brand: { fontFamily: FONTS.monoBold, fontSize: 13, color: COLORS.ink, marginBottom: 12 },
  fieldLabel: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink, marginBottom: 6 },
  dropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  dropdownText: { fontFamily: FONTS.body, fontSize: 14, color: COLORS.ink },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35,31,32,0.55)',
    justifyContent: 'center',
    padding: 24,
  },
  dropdownModal: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 16,
  },
  dropdownModalTitle: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: COLORS.ink,
    marginBottom: 10,
  },
  dropdownOption: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E6DEC8',
  },
  dropdownOptionText: { fontFamily: FONTS.bodySemiBold, fontSize: 14, color: COLORS.ink },
  emptyOpt: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.inkMuted, paddingVertical: 8 },
  historyHeader: { marginTop: 22 },
  sectionTitle: { fontFamily: FONTS.monoBold, fontSize: 12, color: COLORS.ink, marginBottom: 8 },
  filterCard: {
    backgroundColor: COLORS.accentPinkSoft,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 10,
    marginBottom: 8,
  },
  filterCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  filterCardTitle: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink },
  removeFilterButton: { flexDirection: 'row', alignItems: 'center', gap: 5, padding: 4 },
  removeFilterText: { fontFamily: FONTS.bodySemiBold, fontSize: 12, color: COLORS.accentRed },
  totalCard: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 10,
  },
  totalLabel: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.inkMuted },
  totalValue: { fontFamily: FONTS.monoBold, fontSize: 16, color: COLORS.ink },
  legendRow: { flexDirection: 'row', gap: 16, marginBottom: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  legendText: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.inkMuted },
  emptyText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.inkMuted,
    textAlign: 'center',
    marginTop: 12,
  },
  txRow: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 12,
    marginBottom: 8,
  },
  txTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  txTitle: { fontFamily: FONTS.bodySemiBold, fontSize: 14, color: COLORS.ink },
  txMeta: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkMuted, marginTop: 2 },
  txAmount: { fontFamily: FONTS.monoBold, fontSize: 13 },
  txActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E6DEC8',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
  },
});