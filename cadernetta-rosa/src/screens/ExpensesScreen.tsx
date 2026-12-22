import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  Modal,
  Switch,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

type PaymentMethod = 'cash' | 'credit' | 'debit' | 'pix';
type FilterType = 'date' | 'month' | 'category' | 'method';

interface SelectedFilter {
  type: FilterType;
  value: string;
}

interface NamedItem {
  id: string;
  name: string;
}

interface ExpenseRow {
  id: string;
  bank_id: string | null;
  category_id: string;
  amount_cents: number;
  description: string | null;
  payment_method: PaymentMethod;
  expense_date: string; // YYYY-MM-DD
  recurrence_type?: string | null;
}

interface ExpensesScreenProps {
  userId: string;
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  credit: 'Cartão • Crédito',
  debit: 'Cartão • Débito',
  pix: 'PIX',
};

const FILTER_TYPE_OPTIONS: { key: FilterType; label: string }[] = [
  { key: 'date', label: 'Por Dia' },
  { key: 'month', label: 'Por Mês' },
  { key: 'category', label: 'Por Categoria' },
  { key: 'method', label: 'Por Forma de pagamento' },
];

const FILTER_TYPE_LABELS: Record<FilterType, string> = {
  date: 'Por Dia',
  month: 'Por Mês',
  category: 'Por Categoria',
  method: 'Por Forma de pagamento',
};

const FILTER_VALUE_LABELS: Record<FilterType, string> = {
  date: 'SELECIONE O DIA',
  month: 'SELECIONE O MÊS',
  category: 'SELECIONE A CATEGORIA',
  method: 'SELECIONE A FORMA / BANCO',
};

// Paleta retrô para gerar cor consistente por categoria
const CATEGORY_TAG_COLORS = [
  '#E87A90', // Rosa retrô
  '#A3B86C', // Verde-oliva
  '#4A777A', // Azul petróleo
  '#E6B85C', // Amarelo mostarda
  '#D98A6C', // Terracota suave
  '#8C7AA9', // Lavanda retrô
  '#6BA3A0', // Verde água
  '#C97B84', // Rosa antigo
];

function getCategoryColor(categoryId: string, categories: NamedItem[]) {
  const idx = categories.findIndex((c) => c.id === categoryId);
  if (idx === -1) return COLORS.inkMuted;
  return CATEGORY_TAG_COLORS[idx % CATEGORY_TAG_COLORS.length];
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

function addMonthsISO(iso: string, monthsToAdd: number) {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + monthsToAdd, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const day = Math.min(d, lastDay);
  const yy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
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

export function ExpensesScreen({ userId }: ExpensesScreenProps) {
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  const [banks, setBanks] = useState<NamedItem[]>([]);
  const [categories, setCategories] = useState<NamedItem[]>([]);
  const [investments, setInvestments] = useState<NamedItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [saving, setSaving] = useState(false);

  // Formulário / Edição
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateInput, setDateInput] = useState(todayBR());
  const [amountInput, setAmountInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedInvestmentId, setSelectedInvestmentId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [selectedBankId, setSelectedBankId] = useState('');
  const [isInstallment, setIsInstallment] = useState(false);
  const [installmentCountInput, setInstallmentCountInput] = useState('2');

  const [selectedFilters, setSelectedFilters] = useState<SelectedFilter[]>([]);

  async function loadAll() {
    const [bRes, cRes, eRes, iRes] = await Promise.all([
      supabase.from('banks').select('id, name').eq('user_id', userId).order('name'),
      supabase.from('expense_categories').select('id, name').eq('user_id', userId).order('name'),
      supabase
        .from('expenses')
        .select('*')
        .eq('user_id', userId)
        .order('expense_date', { ascending: false }),
      supabase.from('investments').select('id, name').eq('user_id', userId).order('name'),
    ]);

    if (bRes.data) setBanks(bRes.data);
    if (cRes.data) setCategories(cRes.data);
    if (eRes.data) setExpenses(eRes.data);
    if (iRes.data) setInvestments(iRes.data);
  }

  useEffect(() => {
    loadAll();
  }, [userId]);

  const categoryMap = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c) => m.set(c.id, c.name));
    return m;
  }, [categories]);

  const bankMap = useMemo(() => {
    const m = new Map<string, string>();
    banks.forEach((b) => m.set(b.id, b.name));
    return m;
  }, [banks]);

  const investmentMap = useMemo(() => {
    const m = new Map<string, string>();
    investments.forEach((inv) => m.set(inv.id, inv.name));
    return m;
  }, [investments]);

  const isInvestCategorySelected = useMemo(() => {
    const catName = categoryMap.get(selectedCategoryId) || '';
    return catName.trim().toLowerCase() === 'investir';
  }, [selectedCategoryId, categoryMap]);

  const filterOptions = useMemo<Record<FilterType, { key: string; label: string }[]>>(() => {
    const uniqueMonths = Array.from(
      new Set(expenses.map((expense) => expense.expense_date.slice(0, 7)))
    ).sort((a, b) => (a < b ? 1 : -1));

    return {
      date: Array.from(new Set(expenses.map((expense) => expense.expense_date)))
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
      category: categories.map((category) => ({ key: category.id, label: category.name })),
      method: [
        { key: 'cash', label: 'Dinheiro' },
        { key: 'credit', label: 'Cartão • Crédito' },
        { key: 'debit', label: 'Cartão • Débito' },
        { key: 'pix', label: 'PIX' },
        ...banks.map((bank) => ({ key: `bank:${bank.id}`, label: `Banco • ${bank.name}` })),
      ],
    };
  }, [expenses, categories, banks]);

  const availableFilterOptions = FILTER_TYPE_OPTIONS.filter(
    ({ key }) => !selectedFilters.some((filter) => filter.type === key)
  );

  const filteredExpenses = useMemo(() => {
    if (selectedFilters.length === 0) return expenses;

    return expenses.filter((expense) =>
      selectedFilters.every(({ type, value }) => {
        if (!value) return true;
        if (type === 'date') return expense.expense_date === value;
        if (type === 'month') return expense.expense_date.startsWith(value);
        if (type === 'category') return expense.category_id === value;
        if (value.startsWith('bank:')) return expense.bank_id === value.slice('bank:'.length);
        return expense.payment_method === value;
      })
    );
  }, [expenses, selectedFilters]);

  const filteredTotal = useMemo(() => {
    return filteredExpenses.reduce((sum, item) => sum + Number(item.amount_cents), 0);
  }, [filteredExpenses]);

  function resetForm() {
    setEditingId(null);
    setDateInput(todayBR());
    setAmountInput('');
    setNotesInput('');
    setSelectedCategoryId('');
    setSelectedInvestmentId('');
    setPaymentMethod('cash');
    setSelectedBankId('');
    setIsInstallment(false);
    setInstallmentCountInput('2');
  }

  function startEdit(exp: ExpenseRow) {
    setEditingId(exp.id);
    setDateInput(isoToBR(exp.expense_date));
    setAmountInput((Number(exp.amount_cents) / 100).toFixed(2).replace('.', ','));
    setNotesInput(exp.description || '');
    setSelectedCategoryId(exp.category_id);
    setSelectedInvestmentId('');
    setPaymentMethod(exp.payment_method);
    setSelectedBankId(exp.bank_id || '');
    setIsInstallment(false);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function handleSaveExpense() {
    const isoDate = brToISO(dateInput);
    if (!isoDate) {
      return Alert.alert('Data inválida', 'Use o formato DD/MM/AAAA.');
    }

    const totalCents = parseCents(amountInput);
    if (totalCents <= 0) {
      return Alert.alert('Valor inválido', 'Informe um valor maior que zero.');
    }

    if (!selectedCategoryId) {
      return Alert.alert('Categoria obrigatória', 'Selecione uma categoria.');
    }

    if (!editingId && isInvestCategorySelected && !selectedInvestmentId) {
      if (investments.length === 0) {
        return Alert.alert(
          'Nenhum ativo cadastrado',
          'Cadastre pelo menos um ativo na aba Investir antes de lançar um aporte.'
        );
      }
      return Alert.alert(
        'Ativo obrigatório',
        'Selecione para qual ativo de investimento vai este aporte.'
      );
    }

    const needsBank = paymentMethod !== 'cash';
    if (needsBank && !selectedBankId) {
      return Alert.alert('Banco obrigatório', 'Selecione o banco para esta forma de pagamento.');
    }

    const baseDescription =
      notesInput.trim() || categoryMap.get(selectedCategoryId) || 'Despesa';

    setSaving(true);
    try {
      if (editingId) {
        const { error } = await supabase
          .from('expenses')
          .update({
            category_id: selectedCategoryId,
            bank_id: needsBank ? selectedBankId : null,
            amount_cents: totalCents,
            description: baseDescription,
            payment_method: paymentMethod,
            expense_date: isoDate,
          })
          .eq('id', editingId);
        if (error) throw error;
      } else if (paymentMethod === 'credit' && isInstallment) {
        const count = Math.max(2, parseInt(installmentCountInput, 10) || 2);
        const perInstallment = Math.floor(totalCents / count);
        const remainder = totalCents - perInstallment * count;

        const rows = Array.from({ length: count }).map((_, idx) => ({
          user_id: userId,
          category_id: selectedCategoryId,
          bank_id: selectedBankId,
          amount_cents: idx === 0 ? perInstallment + remainder : perInstallment,
          description: `${baseDescription} (${idx + 1}/${count})`,
          payment_method: 'credit',
          expense_date: addMonthsISO(isoDate, idx),
          recurrence_type: 'single',
        }));

        const { error } = await supabase.from('expenses').insert(rows);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('expenses').insert({
          user_id: userId,
          category_id: selectedCategoryId,
          bank_id: needsBank ? selectedBankId : null,
          amount_cents: totalCents,
          description: baseDescription,
          payment_method: paymentMethod,
          expense_date: isoDate,
          recurrence_type: 'single',
        });
        if (error) throw error;

        // Se a categoria for "Investir", registra automaticamente o aporte em investment_transactions
        if (isInvestCategorySelected && selectedInvestmentId) {
          const { error: invTxErr } = await supabase
            .from('investment_transactions')
            .insert({
              user_id: userId,
              investment_id: selectedInvestmentId,
              transaction_type: 'contribution',
              amount_cents: totalCents,
              notes: notesInput.trim() || 'Aporte via Despesas',
              transaction_date: isoDate,
            });
          if (invTxErr) throw invTxErr;
        }
      }

      resetForm();
      loadAll();
    } catch (err: any) {
      Alert.alert('Erro ao salvar', err.message);
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(item: ExpenseRow) {
    Alert.alert('Excluir despesa', 'Deseja remover esta despesa do histórico?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('expenses').delete().eq('id', item.id);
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
      {/* Formulário: Adicionar / Editar Despesa */}
      <RetroCard
        headerLabel={editingId ? 'Editando despesa' : 'Nova despesa'}
        headerBg={editingId ? COLORS.accentYellow : COLORS.accentPink}
        title={editingId ? 'Editar despesa' : 'Adicionar despesa'}
        activeShadow
      >
        <RetroInput
          label="DATA (DD/MM/AAAA)"
          placeholder="18/12/2026"
          value={dateInput}
          onChangeText={setDateInput}
        />

        <RetroInput
          label={
            !editingId && paymentMethod === 'credit' && isInstallment
              ? 'VALOR TOTAL DA COMPRA (R$)'
              : 'VALOR (R$)'
          }
          placeholder="0,00"
          keyboardType="decimal-pad"
          value={amountInput}
          onChangeText={setAmountInput}
        />

        <RetroInput
          label="OBSERVAÇÃO"
          placeholder="ex: Mercado, Farmácia, Aporte mensal..."
          value={notesInput}
          onChangeText={setNotesInput}
        />

        <RetroDropdown
          label="CATEGORIA"
          placeholder="Selecione a categoria..."
          valueLabel={selectedCategoryId ? categoryMap.get(selectedCategoryId) || '' : ''}
          options={categories.map((c) => ({ key: c.id, label: c.name }))}
          onSelect={(key) => {
            setSelectedCategoryId(key);
            const catName = categoryMap.get(key) || '';
            if (catName.trim().toLowerCase() === 'investir') {
              if (!selectedInvestmentId && investments[0]) {
                setSelectedInvestmentId(investments[0].id);
              }
            } else {
              setSelectedInvestmentId('');
            }
          }}
        />

        {!editingId && isInvestCategorySelected && (
          <View style={styles.investBox}>
            <Text style={styles.investHint}>
              Este valor será lançado automaticamente como Aporte na aba Investir.
            </Text>
            <RetroDropdown
              label="ATIVO DE INVESTIMENTO"
              placeholder={
                investments.length === 0
                  ? 'Cadastre um ativo na aba Investir'
                  : 'Selecione o ativo...'
              }
              valueLabel={
                selectedInvestmentId ? investmentMap.get(selectedInvestmentId) || '' : ''
              }
              options={investments.map((inv) => ({ key: inv.id, label: inv.name }))}
              onSelect={(key) => setSelectedInvestmentId(key)}
            />
          </View>
        )}

        <RetroDropdown
          label="FORMA DE PAGAMENTO"
          placeholder="Selecione..."
          valueLabel={PAYMENT_LABELS[paymentMethod]}
          options={[
            { key: 'cash', label: 'Dinheiro' },
            { key: 'credit', label: 'Cartão • Crédito' },
            { key: 'debit', label: 'Cartão • Débito' },
            { key: 'pix', label: 'PIX' },
          ]}
          onSelect={(key) => {
            const pm = key as PaymentMethod;
            setPaymentMethod(pm);
            if (pm === 'cash') setSelectedBankId('');
            if (pm !== 'credit') setIsInstallment(false);
          }}
        />

        {paymentMethod !== 'cash' && (
          <RetroDropdown
            label="BANCO / CONTA"
            placeholder="Selecione o banco..."
            valueLabel={selectedBankId ? bankMap.get(selectedBankId) || '' : ''}
            options={banks.map((b) => ({ key: b.id, label: b.name }))}
            onSelect={(key) => setSelectedBankId(key)}
          />
        )}

        {!editingId && paymentMethod === 'credit' && (
          <View style={styles.installmentBox}>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Compra parcelada?</Text>
              <Switch
                value={isInstallment}
                onValueChange={setIsInstallment}
                trackColor={{ false: '#CCC', true: COLORS.accentPink }}
              />
            </View>
            {isInstallment && (
              <RetroInput
                label="QUANTIDADE DE PARCELAS"
                placeholder="ex: 6"
                keyboardType="number-pad"
                value={installmentCountInput}
                onChangeText={setInstallmentCountInput}
              />
            )}
          </View>
        )}

        <View style={{ gap: 8 }}>
          <RetroButton
            label={
              saving
                ? 'SALVANDO...'
                : editingId
                ? 'SALVAR ALTERAÇÕES'
                : isInvestCategorySelected
                ? '+ SALVAR DESPESA E APORTE'
                : '+ SALVAR DESPESA'
            }
            onPress={handleSaveExpense}
            bg={
              editingId
                ? COLORS.accentYellow
                : isInvestCategorySelected
                ? COLORS.accentLime
                : COLORS.accentPink
            }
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
        <Text style={styles.sectionTitle}>HISTÓRICO ({filteredExpenses.length})</Text>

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

        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>
            {selectedFilters.some((filter) => filter.value)
              ? 'TOTAL FILTRADO'
              : 'TOTAL DE DESPESAS'}
          </Text>
          <Text style={[styles.totalValue, { color: COLORS.accentRed }]}>
            {formatBRL(filteredTotal)}
          </Text>
        </View>
      </View>

      {/* Legenda de cores (Dinheiro = Verde, Conta = Azul) */}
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

      {/* Lista de Despesas com Borda Verde (Dinheiro) / Azul (Conta) e Tag por Categoria */}
      {filteredExpenses.length === 0 ? (
        <Text style={styles.emptyText}>Nenhuma despesa encontrada.</Text>
      ) : (
        filteredExpenses.map((exp) => {
          const isCash = exp.payment_method === 'cash';
          const cardAccentColor = isCash ? COLORS.accentLime : COLORS.accentBlue;
          const catName = categoryMap.get(exp.category_id) || 'Categoria';
          const catColor = getCategoryColor(exp.category_id, categories);
          const bankName = exp.bank_id ? bankMap.get(exp.bank_id) || 'Banco' : '';
          const methodText = isCash
            ? 'Dinheiro'
            : `${PAYMENT_LABELS[exp.payment_method]} • ${bankName}`;

          return (
            <View
              key={exp.id}
              style={[styles.txRow, { borderLeftWidth: 6, borderLeftColor: cardAccentColor }]}
            >
              <View style={styles.txTopRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={styles.tagRow}>
                    <View style={[styles.categoryTag, { backgroundColor: catColor }]}>
                      <Text style={styles.categoryTagText}>{catName.toUpperCase()}</Text>
                    </View>
                  </View>
                  <Text style={styles.txTitle}>{exp.description || catName}</Text>
                  <Text style={styles.txMeta}>
                    {isoToBR(exp.expense_date)} • {methodText}
                  </Text>
                </View>
                <Text style={[styles.txAmount, { color: COLORS.accentRed }]}>
                  - {formatBRL(Number(exp.amount_cents))}
                </Text>
              </View>

              <View style={styles.txActions}>
                <Pressable style={styles.actionBtn} onPress={() => startEdit(exp)}>
                  <FontAwesome name="pencil" size={11} color={COLORS.accentBlue} />
                  <Text style={[styles.actionText, { color: COLORS.accentBlue }]}>
                    Editar
                  </Text>
                </Pressable>
                <Pressable style={styles.actionBtn} onPress={() => confirmDelete(exp)}>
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
  content: { padding: 18, paddingTop: 44, paddingBottom: 40 },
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
  investBox: {
    backgroundColor: '#E9F0D8',
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 10,
    marginBottom: 12,
  },
  investHint: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12,
    color: COLORS.ink,
    marginBottom: 8,
  },
  installmentBox: {
    backgroundColor: COLORS.accentPinkSoft,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 10,
    marginBottom: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: { fontFamily: FONTS.bodySemiBold, fontSize: 13, color: COLORS.ink },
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
  totalValue: { fontFamily: FONTS.monoBold, fontSize: 16 },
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
  tagRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  categoryTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  categoryTagText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    color: COLORS.ink,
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