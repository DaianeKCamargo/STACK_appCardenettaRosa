import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  Modal,
  Switch,
  Image,
} from 'react-native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

type PaymentFilter = 'all' | 'credit' | 'debit' | 'pix' | 'cash';
type PaymentMethod = 'credit' | 'debit' | 'pix' | 'cash';

interface NamedItem {
  id: string;
  name: string;
}

interface ProjectedExpense {
  key: string;
  id?: string;
  recurringRuleId?: string;
  description: string;
  amount_cents: number;
  payment_method: PaymentMethod;
  bank_id: string;
  category_id: string;
  expense_date: string;
  isRecurringProjection: boolean;
  isOverride: boolean;
}

interface DashboardScreenProps {
  userId: string;
  onNavigate?: (tab: 'incomes' | 'expenses') => void;
}

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function parseCents(text: string) {
  const normalized = text.replace(/[^\d.,]/g, '').replace(',', '.');
  const val = parseFloat(normalized);
  return isNaN(val) ? 0 : Math.round(val * 100);
}

function pad2(n: number) {
  return n < 10 ? `0${n}` : `${n}`;
}

const PAYMENT_FILTER_LABELS: Record<PaymentFilter, string> = {
  all: 'Todas as formas',
  credit: 'Crédito',
  debit: 'Débito',
  pix: 'PIX',
  cash: 'Dinheiro',
};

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
    <View style={{ marginBottom: 10 }}>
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

export function DashboardScreen({ userId }: DashboardScreenProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1..12

  // Filtros das despesas (abaixo do balanço)
  const [selectedBankId, setSelectedBankId] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');

  // Cadastros auxiliares
  const [banks, setBanks] = useState<NamedItem[]>([]);
  const [categories, setCategories] = useState<NamedItem[]>([]);
  const [incomeSources, setIncomeSources] = useState<NamedItem[]>([]);

  // Dados do mês
  const [incomes, setIncomes] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [recurringRules, setRecurringRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Modal de edição rápida
  const [modalVisible, setModalVisible] = useState(false);
  const [entryType, setEntryType] = useState<'expense' | 'income'>('expense');
  const [descInput, setDescInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [bankIdInput, setBankIdInput] = useState('');
  const [catOrSrcInput, setCatOrSrcInput] = useState('');
  const [methodInput, setMethodInput] = useState<PaymentMethod>('debit');
  const [isMonthlyRule, setIsMonthlyRule] = useState(false);

  // Contexto para edição de recorrente
  const [editingItem, setEditingItem] = useState<ProjectedExpense | null>(null);

  const monthStart = `${year}-${pad2(month)}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${pad2(month)}-${pad2(lastDay)}`;
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  async function loadMetadata() {
    const [bRes, cRes, sRes] = await Promise.all([
      supabase.from('banks').select('id, name').eq('user_id', userId).order('name'),
      supabase.from('expense_categories').select('id, name').eq('user_id', userId).order('name'),
      supabase.from('income_sources').select('id, name').eq('user_id', userId).order('name'),
    ]);
    if (bRes.data) {
      setBanks(bRes.data);
      if (!bankIdInput && bRes.data[0]) setBankIdInput(bRes.data[0].id);
    }
    if (cRes.data) setCategories(cRes.data);
    if (sRes.data) setIncomeSources(sRes.data);
  }

  async function loadMonthData() {
    setLoading(true);
    const [incRes, expRes, recRes] = await Promise.all([
      supabase
        .from('incomes')
        .select('*')
        .eq('user_id', userId)
        .gte('received_date', monthStart)
        .lte('received_date', monthEnd),
      supabase
        .from('expenses')
        .select('*')
        .eq('user_id', userId)
        .gte('expense_date', monthStart)
        .lte('expense_date', monthEnd),
      supabase
        .from('recurring_expenses')
        .select('*')
        .eq('user_id', userId)
        .lte('start_date', monthEnd)
        .or(`end_date.is.null,end_date.gte.${monthStart}`),
    ]);

    setIncomes(incRes.data || []);
    setExpenses(expRes.data || []);
    setRecurringRules(recRes.data || []);
    setLoading(false);
  }

  useEffect(() => {
    loadMetadata();
  }, [userId]);

  useEffect(() => {
    loadMonthData();
  }, [userId, year, month]);

  // Todas as despesas projetadas do mês (para o balanço geral do mês)
  const allMonthExpenses: ProjectedExpense[] = useMemo(() => {
    const overridesByRule = new Map<string, any>();
    const standalone: ProjectedExpense[] = [];

    for (const exp of expenses) {
      if (exp.recurrence_type === 'monthly_override' && exp.recurring_rule_id) {
        overridesByRule.set(exp.recurring_rule_id, exp);
        if (!exp.is_skipped) {
          standalone.push({
            key: `ov-${exp.id}`,
            id: exp.id,
            recurringRuleId: exp.recurring_rule_id,
            description: exp.description,
            amount_cents: exp.amount_cents,
            payment_method: exp.payment_method,
            bank_id: exp.bank_id,
            category_id: exp.category_id,
            expense_date: exp.expense_date,
            isRecurringProjection: false,
            isOverride: true,
          });
        }
      } else if (!exp.is_skipped) {
        standalone.push({
          key: `exp-${exp.id}`,
          id: exp.id,
          description: exp.description,
          amount_cents: exp.amount_cents,
          payment_method: exp.payment_method,
          bank_id: exp.bank_id,
          category_id: exp.category_id,
          expense_date: exp.expense_date,
          isRecurringProjection: false,
          isOverride: false,
        });
      }
    }

    const fromRules: ProjectedExpense[] = [];
    for (const rule of recurringRules) {
      if (overridesByRule.has(rule.id)) continue;
      const day = Math.min(rule.day_of_month, lastDay);
      fromRules.push({
        key: `rule-${rule.id}`,
        recurringRuleId: rule.id,
        description: rule.description,
        amount_cents: rule.amount_cents,
        payment_method: rule.payment_method,
        bank_id: rule.bank_id,
        category_id: rule.category_id,
        expense_date: `${year}-${pad2(month)}-${pad2(day)}`,
        isRecurringProjection: true,
        isOverride: false,
      });
    }

    return [...standalone, ...fromRules];
  }, [expenses, recurringRules, year, month, lastDay]);

  // Despesas filtradas pelos dropdowns abaixo do balanço
  const filteredExpenses = useMemo(() => {
    return allMonthExpenses.filter((item) => {
      if (selectedBankId !== 'all' && item.bank_id !== selectedBankId) return false;
      if (paymentFilter !== 'all' && item.payment_method !== paymentFilter) return false;
      return true;
    });
  }, [allMonthExpenses, selectedBankId, paymentFilter]);

  // Balanço geral do mês
  const totalIncomes = incomes.reduce((sum, i) => sum + Number(i.amount_cents), 0);
  const totalMonthExpenses = allMonthExpenses.reduce((sum, e) => sum + Number(e.amount_cents), 0);
  const balance = totalIncomes - totalMonthExpenses;

  // Subtotal das despesas filtradas
  const filteredExpensesTotal = filteredExpenses.reduce(
    (sum, e) => sum + Number(e.amount_cents),
    0
  );

  const selectedBankLabel = useMemo(() => {
    if (selectedBankId === 'all') return 'Todos os bancos';
    return banks.find((b) => b.id === selectedBankId)?.name || 'Todos os bancos';
  }, [selectedBankId, banks]);

  function changeMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
  }

  async function handleSaveEntry() {
    const cents = parseCents(amountInput);
    if (!descInput.trim() || cents <= 0 || !bankIdInput || !catOrSrcInput) {
      return Alert.alert(
        'Campos obrigatórios',
        'Preencha descrição, valor, banco e categoria/origem.'
      );
    }

    if (entryType === 'income') {
      const { error } = await supabase.from('incomes').insert({
        user_id: userId,
        bank_id: bankIdInput,
        source_id: catOrSrcInput,
        amount_cents: cents,
        description: descInput.trim(),
        received_date: `${year}-${pad2(month)}-01`,
      });
      if (error) return Alert.alert('Erro', error.message);
    } else if (editingItem && editingItem.recurringRuleId) {
      Alert.alert(
        'Editar despesa recorrente',
        'Deseja aplicar esta alteração apenas neste mês ou neste e nos próximos?',
        [
          {
            text: 'Só este mês',
            onPress: async () => {
              if (editingItem.isOverride && editingItem.id) {
                await supabase
                  .from('expenses')
                  .update({
                    amount_cents: cents,
                    description: descInput.trim(),
                    bank_id: bankIdInput,
                    category_id: catOrSrcInput,
                    payment_method: methodInput,
                  })
                  .eq('id', editingItem.id);
              } else {
                await supabase.from('expenses').insert({
                  user_id: userId,
                  bank_id: bankIdInput,
                  category_id: catOrSrcInput,
                  recurring_rule_id: editingItem.recurringRuleId,
                  amount_cents: cents,
                  description: descInput.trim(),
                  payment_method: methodInput,
                  expense_date: editingItem.expense_date,
                  recurrence_type: 'monthly_override',
                  is_skipped: false,
                });
              }
              setModalVisible(false);
              loadMonthData();
            },
          },
          {
            text: 'Este e próximos',
            onPress: async () => {
              const prevMonthEnd = new Date(year, month - 1, 0);
              const endStr = `${prevMonthEnd.getFullYear()}-${pad2(prevMonthEnd.getMonth() + 1)}-${pad2(prevMonthEnd.getDate())}`;
              await supabase
                .from('recurring_expenses')
                .update({ end_date: endStr })
                .eq('id', editingItem.recurringRuleId);
              await supabase.from('recurring_expenses').insert({
                user_id: userId,
                bank_id: bankIdInput,
                category_id: catOrSrcInput,
                amount_cents: cents,
                description: descInput.trim(),
                payment_method: methodInput,
                day_of_month: Number(editingItem.expense_date.split('-')[2]) || 1,
                start_date: monthStart,
              });
              setModalVisible(false);
              loadMonthData();
            },
          },
        ]
      );
      return;
    } else if (isMonthlyRule) {
      const { error } = await supabase.from('recurring_expenses').insert({
        user_id: userId,
        bank_id: bankIdInput,
        category_id: catOrSrcInput,
        amount_cents: cents,
        description: descInput.trim(),
        payment_method: methodInput,
        day_of_month: Math.min(now.getDate(), 28),
        start_date: monthStart,
      });
      if (error) return Alert.alert('Erro', error.message);
    } else {
      const { error } = await supabase.from('expenses').insert({
        user_id: userId,
        bank_id: bankIdInput,
        category_id: catOrSrcInput,
        amount_cents: cents,
        description: descInput.trim(),
        payment_method: methodInput,
        expense_date: `${year}-${pad2(month)}-${pad2(Math.min(now.getDate(), lastDay))}`,
        recurrence_type: 'single',
      });
      if (error) return Alert.alert('Erro', error.message);
    }

    setModalVisible(false);
    loadMonthData();
  }

  function handleExpensePress(item: ProjectedExpense) {
    Alert.alert(
      item.description,
      `${formatBRL(item.amount_cents)} • ${item.payment_method.toUpperCase()}`,
      [
        { text: 'Fechar', style: 'cancel' },
        {
          text: 'Editar',
          onPress: () => {
            setEditingItem(item);
            setEntryType('expense');
            setDescInput(item.description);
            setAmountInput((item.amount_cents / 100).toFixed(2).replace('.', ','));
            setBankIdInput(item.bank_id);
            setCatOrSrcInput(item.category_id);
            setMethodInput(item.payment_method);
            setIsMonthlyRule(false);
            setModalVisible(true);
          },
        },
        {
          text: item.recurringRuleId ? 'Cancelar mês' : 'Excluir',
          style: 'destructive',
          onPress: async () => {
            if (item.recurringRuleId && !item.id) {
              await supabase.from('expenses').insert({
                user_id: userId,
                bank_id: item.bank_id,
                category_id: item.category_id,
                recurring_rule_id: item.recurringRuleId,
                amount_cents: 0,
                description: item.description,
                payment_method: item.payment_method,
                expense_date: item.expense_date,
                recurrence_type: 'monthly_override',
                is_skipped: true,
              });
            } else if (item.id) {
              await supabase.from('expenses').delete().eq('id', item.id);
            }
            loadMonthData();
          },
        },
      ]
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Logo no topo */}
      <View style={styles.logoContainer}>
        <Image
          source={require('../../assets/escrita_logo.png')}
          style={styles.logoImage}
          resizeMode="contain"
        />
      </View>

      {/* Navegação de Mês */}
      <View style={styles.monthRow}>
        <Pressable style={styles.monthBtn} onPress={() => changeMonth(-1)}>
          <Text style={styles.monthBtnText}>{'<'}</Text>
        </Pressable>
        <Text style={styles.monthLabel}>{monthLabel.toUpperCase()}</Text>
        <Pressable style={styles.monthBtn} onPress={() => changeMonth(1)}>
          <Text style={styles.monthBtnText}>{'>'}</Text>
        </Pressable>
      </View>

      {/* Card de Saldo (limpo, sem botões de adicionar) */}
      <RetroCard
        headerLabel={loading ? 'Carregando...' : 'Balanço do mês'}
        headerBg={COLORS.accentPink}
        title={formatBRL(balance)}
        activeShadow
      >
        <View style={styles.summarySplit}>
          <View>
            <Text style={styles.smallLabel}>ENTRADAS</Text>
            <Text style={[styles.summaryVal, { color: COLORS.accentLime }]}>
              {formatBRL(totalIncomes)}
            </Text>
          </View>
          <View>
            <Text style={styles.smallLabel}>SAÍDAS</Text>
            <Text style={[styles.summaryVal, { color: COLORS.accentRed }]}>
              {formatBRL(totalMonthExpenses)}
            </Text>
          </View>
        </View>
      </RetroCard>

      {/* Filtros pertinentes às Despesas (abaixo do balanço, em dropdown) */}
      <View style={styles.filtersSection}>
        <Text style={styles.sectionTitle}>DESPESAS ({filteredExpenses.length})</Text>

        <RetroDropdown
          label="BANCO / CONTA"
          placeholder="Selecione o banco..."
          valueLabel={selectedBankLabel}
          options={[
            { key: 'all', label: 'Todos os bancos' },
            ...banks.map((b) => ({ key: b.id, label: b.name })),
          ]}
          onSelect={(key) => setSelectedBankId(key)}
        />

        <RetroDropdown
          label="FORMA DE PAGAMENTO"
          placeholder="Selecione a forma..."
          valueLabel={PAYMENT_FILTER_LABELS[paymentFilter]}
          options={[
            { key: 'all', label: 'Todas as formas' },
            { key: 'credit', label: 'Crédito' },
            { key: 'debit', label: 'Débito' },
            { key: 'pix', label: 'PIX' },
            { key: 'cash', label: 'Dinheiro' },
          ]}
          onSelect={(key) => setPaymentFilter(key as PaymentFilter)}
        />

        {/* Total das despesas conforme o filtro selecionado */}
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>
            {selectedBankId !== 'all' || paymentFilter !== 'all'
              ? 'TOTAL FILTRADO'
              : 'TOTAL DE DESPESAS'}
          </Text>
          <Text style={[styles.totalValue, { color: COLORS.accentRed }]}>
            {formatBRL(filteredExpensesTotal)}
          </Text>
        </View>
      </View>

      {/* Lista de Despesas */}
      {filteredExpenses.length === 0 ? (
        <Text style={styles.emptyText}>Nenhuma despesa encontrada para este filtro.</Text>
      ) : (
        filteredExpenses.map((item) => (
          <Pressable key={item.key} style={styles.txRow} onPress={() => handleExpensePress(item)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.txDesc}>{item.description}</Text>
              <Text style={styles.txMeta}>
                {item.payment_method.toUpperCase()}
                {item.isRecurringProjection ? ' • MENSAL' : ''}
                {item.isOverride ? ' • MÊS EDITADO' : ''}
              </Text>
            </View>
            <Text style={[styles.txAmount, { color: COLORS.accentRed }]}>
              - {formatBRL(item.amount_cents)}
            </Text>
          </Pressable>
        ))
      )}

      {/* Modal de Edição Rápida */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalInner}>
            <RetroCard
              headerLabel={editingItem ? 'Editar despesa' : entryType === 'expense' ? 'Nova despesa' : 'Nova receita'}
              headerBg={entryType === 'expense' ? COLORS.accentPink : COLORS.accentLime}
              title={editingItem ? 'Atualizar lançamento' : 'Registrar valor'}
              activeShadow
            >
              <RetroInput
                label="DESCRIÇÃO"
                placeholder="ex: Mercado, Aluguel, Salário"
                value={descInput}
                onChangeText={setDescInput}
              />
              <RetroInput
                label="VALOR (R$)"
                placeholder="0,00"
                keyboardType="decimal-pad"
                value={amountInput}
                onChangeText={setAmountInput}
              />

              <Text style={styles.fieldLabel}>BANCO</Text>
              <View style={styles.wrapRow}>
                {banks.map((b) => (
                  <Pressable
                    key={b.id}
                    style={[styles.chip, bankIdInput === b.id && styles.chipActive]}
                    onPress={() => setBankIdInput(b.id)}
                  >
                    <Text style={styles.chipText}>{b.name}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>
                {entryType === 'expense' ? 'CATEGORIA' : 'ORIGEM'}
              </Text>
              <View style={styles.wrapRow}>
                {(entryType === 'expense' ? categories : incomeSources).map((c) => (
                  <Pressable
                    key={c.id}
                    style={[styles.chip, catOrSrcInput === c.id && styles.chipActive]}
                    onPress={() => setCatOrSrcInput(c.id)}
                  >
                    <Text style={styles.chipText}>{c.name}</Text>
                  </Pressable>
                ))}
              </View>

              {entryType === 'expense' && (
                <>
                  <Text style={styles.fieldLabel}>FORMA DE PAGAMENTO</Text>
                  <View style={styles.wrapRow}>
                    {(['debit', 'credit', 'pix', 'cash'] as PaymentMethod[]).map((m) => (
                      <Pressable
                        key={m}
                        style={[styles.chip, methodInput === m && styles.chipActive]}
                        onPress={() => setMethodInput(m)}
                      >
                        <Text style={styles.chipText}>{m.toUpperCase()}</Text>
                      </Pressable>
                    ))}
                  </View>

                  {!editingItem && (
                    <View style={styles.switchRow}>
                      <Text style={styles.switchLabel}>Repetir todo mês (regra dinâmica)?</Text>
                      <Switch
                        value={isMonthlyRule}
                        onValueChange={setIsMonthlyRule}
                        trackColor={{ false: '#CCC', true: COLORS.accentPink }}
                      />
                    </View>
                  )}
                </>
              )}

              <View style={styles.ctaRow}>
                <View style={{ flex: 1 }}>
                  <RetroButton label="SALVAR" onPress={handleSaveEntry} bg={COLORS.accentLime} />
                </View>
                <View style={{ flex: 1 }}>
                  <RetroButton label="CANCELAR" onPress={() => setModalVisible(false)} bg={COLORS.surface} />
                </View>
              </View>
            </RetroCard>
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 18, paddingTop: 56, paddingBottom: 36 },
  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  logoImage: {
    width: 400,
    height: 150,
  },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  monthBtn: {
    width: 36,
    height: 36,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBtnText: { fontFamily: FONTS.monoBold, fontSize: 16, color: COLORS.ink },
  monthLabel: { fontFamily: FONTS.monoBold, fontSize: 14, color: COLORS.ink },
  summarySplit: { flexDirection: 'row', justifyContent: 'space-between' },
  smallLabel: { fontFamily: FONTS.monoBold, fontSize: 10, color: COLORS.inkMuted },
  summaryVal: { fontFamily: FONTS.monoBold, fontSize: 16 },
  filtersSection: { marginTop: 20 },
  sectionTitle: { fontFamily: FONTS.monoBold, fontSize: 12, color: COLORS.ink, marginBottom: 10 },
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
  modalInner: { flexGrow: 1, justifyContent: 'center' },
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
  totalCard: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: 12,
  },
  totalLabel: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.inkMuted },
  totalValue: { fontFamily: FONTS.monoBold, fontSize: 16 },
  emptyText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.inkMuted,
    textAlign: 'center',
    marginTop: 12,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 12,
    marginBottom: 8,
  },
  txDesc: { fontFamily: FONTS.bodySemiBold, fontSize: 14, color: COLORS.ink },
  txMeta: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkMuted, marginTop: 2 },
  txAmount: { fontFamily: FONTS.monoBold, fontSize: 13 },
  chip: {
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 8,
    marginBottom: 6,
  },
  chipActive: { backgroundColor: COLORS.accentPinkSoft },
  chipText: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 10 },
  switchLabel: { flex: 1, fontFamily: FONTS.bodySemiBold, fontSize: 12, color: COLORS.ink },
  ctaRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
});