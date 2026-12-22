import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  Switch,
  Modal,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

type AssetClass = 'fixed_income' | 'stocks' | 'reits' | 'crypto';
type RateType =
  | 'annual_pct'
  | 'cdi_pct'
  | 'ipca_plus'
  | 'dividend_yield_pct'
  | 'target_return_pct';

interface ItemRow {
  id: string;
  name: string;
  has_dedicated_control?: boolean;
  code?: string;
  asset_class?: AssetClass | null;
  rate_type?: RateType | null;
  rate_value?: number | null;
}

type SectionKey = 'banks' | 'income_sources' | 'expense_categories' | 'invest';

interface SettingsScreenProps {
  userId: string;
  onProfileUpdated: () => void;
}

const DEFAULT_TX_TYPES = [
  { code: 'withdrawal', name: 'Retirada' },
  { code: 'reinvestment', name: 'Reinvestimento' },
  { code: 'yield', name: 'Rendimento / Dividendo' },
];

const ASSET_CLASS_OPTIONS: { key: AssetClass; label: string }[] = [
  { key: 'fixed_income', label: 'Renda Fixa' },
  { key: 'stocks', label: 'Ações' },
  { key: 'reits', label: 'FIIs' },
  { key: 'crypto', label: 'Cripto' },
];

const RATE_TYPES_BY_CLASS: Record<AssetClass, { key: RateType; label: string; placeholder: string }[]> = {
  fixed_income: [
    { key: 'annual_pct', label: '% a.a.', placeholder: 'ex: 13,75' },
    { key: 'cdi_pct', label: '% do CDI', placeholder: 'ex: 100' },
    { key: 'ipca_plus', label: 'IPCA + %', placeholder: 'ex: 6,5' },
  ],
  stocks: [
    { key: 'dividend_yield_pct', label: 'DY % a.a.', placeholder: 'ex: 8,0' },
    { key: 'target_return_pct', label: 'Alvo % a.a.', placeholder: 'ex: 15,0' },
  ],
  reits: [
    { key: 'dividend_yield_pct', label: 'DY % a.a.', placeholder: 'ex: 10,5' },
    { key: 'target_return_pct', label: 'Alvo % a.a.', placeholder: 'ex: 12,0' },
  ],
  crypto: [
    { key: 'target_return_pct', label: 'Alvo % a.a.', placeholder: 'ex: 25,0' },
    { key: 'annual_pct', label: 'Staking % a.a.', placeholder: 'ex: 4,5' },
  ],
};

function formatRateLabel(assetClass?: AssetClass | null, rateType?: RateType | null, rateValue?: number | null) {
  const clsLabel =
    ASSET_CLASS_OPTIONS.find((c) => c.key === (assetClass || 'fixed_income'))?.label || 'Renda Fixa';
  if (rateValue === null || rateValue === undefined) return clsLabel;
  const numStr = String(rateValue).replace('.', ',');
  if (rateType === 'cdi_pct') return `${clsLabel} • ${numStr}% do CDI`;
  if (rateType === 'ipca_plus') return `${clsLabel} • IPCA + ${numStr}% a.a.`;
  if (rateType === 'dividend_yield_pct') return `${clsLabel} • DY ${numStr}% a.a.`;
  if (rateType === 'target_return_pct') return `${clsLabel} • Alvo ${numStr}% a.a.`;
  return `${clsLabel} • ${numStr}% a.a.`;
}

function slugifyCode(label: string) {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function SettingsScreen({ userId, onProfileUpdated }: SettingsScreenProps) {
  const [section, setSection] = useState<SectionKey>('expense_categories');
  const [items, setItems] = useState<ItemRow[]>([]);
  const [nameInput, setNameInput] = useState('');
  const [dedicated, setDedicated] = useState(false);
  const [hasInvestments, setHasInvestments] = useState(false);

  // Estados da aba Investir (criação)
  const [assets, setAssets] = useState<ItemRow[]>([]);
  const [assetInput, setAssetInput] = useState('');
  const [assetClass, setAssetClass] = useState<AssetClass>('fixed_income');
  const [rateType, setRateType] = useState<RateType>('annual_pct');
  const [rateValueInput, setRateValueInput] = useState('');

  const [txTypes, setTxTypes] = useState<ItemRow[]>([]);
  const [txTypeInput, setTxTypeInput] = useState('');

  // Modal de edição (Categorias / Bancos / Rendas)
  const [editingItem, setEditingItem] = useState<ItemRow | null>(null);
  const [editNameInput, setEditNameInput] = useState('');
  const [editDedicated, setEditDedicated] = useState(false);

  // Modal de edição (Ativo)
  const [editingAsset, setEditingAsset] = useState<ItemRow | null>(null);
  const [editAssetName, setEditAssetName] = useState('');
  const [editAssetClass, setEditAssetClass] = useState<AssetClass>('fixed_income');
  const [editRateType, setEditRateType] = useState<RateType>('annual_pct');
  const [editRateValue, setEditRateValue] = useState('');

  // Modal de edição (Tipo de Movimentação)
  const [editingTxType, setEditingTxType] = useState<ItemRow | null>(null);
  const [editTxTypeName, setEditTxTypeName] = useState('');

  async function fetchItems() {
    if (section === 'invest') {
      const [aRes, tRes] = await Promise.all([
        supabase
          .from('investments')
          .select('id, name, asset_class, rate_type, rate_value')
          .eq('user_id', userId)
          .order('name'),
        supabase
          .from('investment_transaction_types')
          .select('id, name, code')
          .eq('user_id', userId)
          .order('name'),
      ]);

      if (!aRes.error && aRes.data) setAssets(aRes.data as ItemRow[]);

      if (!tRes.error && tRes.data) {
        if (tRes.data.length === 0) {
          const { data: inserted, error: seedErr } = await supabase
            .from('investment_transaction_types')
            .insert(
              DEFAULT_TX_TYPES.map((t) => ({
                user_id: userId,
                code: t.code,
                name: t.name,
              }))
            )
            .select('id, name, code');

          if (!seedErr && inserted) {
            setTxTypes(inserted as ItemRow[]);
          } else {
            setTxTypes([]);
          }
        } else {
          setTxTypes(tRes.data as ItemRow[]);
        }
      }
      return;
    }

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
    setNameInput('');
    setDedicated(false);
    setAssetInput('');
    setAssetClass('fixed_income');
    setRateType('annual_pct');
    setRateValueInput('');
    setTxTypeInput('');
    setEditingItem(null);
    setEditingAsset(null);
    setEditingTxType(null);
    fetchItems();
  }, [section]);

  useEffect(() => {
    fetchProfile();
  }, []);

  // --- Criar / Editar / Excluir (Categorias, Bancos, Rendas) ---
  async function handleAddItem() {
    if (section === 'invest') return;
    const trimmed = nameInput.trim();
    if (!trimmed) return Alert.alert('Atenção', 'Digite um nome.');

    const payload: any = { name: trimmed, user_id: userId };
    if (section === 'expense_categories') {
      payload.has_dedicated_control = dedicated;
    }

    const { error } = await supabase.from(section).insert(payload);
    if (error) return Alert.alert('Erro ao adicionar', error.message);

    setNameInput('');
    setDedicated(false);
    fetchItems();
  }

  function openEditModal(item: ItemRow) {
    setEditingItem(item);
    setEditNameInput(item.name);
    setEditDedicated(Boolean(item.has_dedicated_control));
  }

  async function handleSaveEditItem() {
    if (!editingItem || section === 'invest') return;
    const trimmed = editNameInput.trim();
    if (!trimmed) return Alert.alert('Atenção', 'Digite um nome.');

    const payload: any = { name: trimmed };
    if (section === 'expense_categories') {
      payload.has_dedicated_control = editDedicated;
    }

    const { error } = await supabase.from(section).update(payload).eq('id', editingItem.id);
    if (error) return Alert.alert('Erro ao editar', error.message);

    setEditingItem(null);
    fetchItems();
  }

  function confirmDelete(item: ItemRow) {
    if (section === 'invest') return;
    Alert.alert('Excluir item', `Deseja excluir "${item.name}"?`, [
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
    ]);
  }

  // --- Criar / Editar / Excluir Ativos ---
  async function handleAddAsset() {
    const trimmed = assetInput.trim();
    if (!trimmed) return Alert.alert('Atenção', 'Digite o nome do ativo.');

    let parsedRate: number | null = null;
    if (rateValueInput.trim()) {
      const normalized = rateValueInput.replace(',', '.').replace(/[^\d.-]/g, '');
      const n = parseFloat(normalized);
      if (isNaN(n)) {
        return Alert.alert('Taxa inválida', 'Informe um número válido (ex: 13,75 ou 100).');
      }
      parsedRate = n;
    }

    const { error } = await supabase.from('investments').insert({
      user_id: userId,
      name: trimmed,
      asset_class: assetClass,
      rate_type: rateType,
      rate_value: parsedRate,
    });
    if (error) return Alert.alert('Erro ao adicionar ativo', error.message);

    setAssetInput('');
    setAssetClass('fixed_income');
    setRateType('annual_pct');
    setRateValueInput('');
    fetchItems();
  }

  function openEditAssetModal(item: ItemRow) {
    const cls = (item.asset_class || 'fixed_income') as AssetClass;
    const validRates = RATE_TYPES_BY_CLASS[cls];
    const rt =
      item.rate_type && validRates.some((r) => r.key === item.rate_type)
        ? item.rate_type
        : validRates[0].key;

    setEditingAsset(item);
    setEditAssetName(item.name);
    setEditAssetClass(cls);
    setEditRateType(rt);
    setEditRateValue(
      item.rate_value !== null && item.rate_value !== undefined
        ? String(item.rate_value).replace('.', ',')
        : ''
    );
  }

  async function handleSaveEditAsset() {
    if (!editingAsset) return;
    const trimmed = editAssetName.trim();
    if (!trimmed) return Alert.alert('Atenção', 'Digite o nome do ativo.');

    let parsedRate: number | null = null;
    if (editRateValue.trim()) {
      const normalized = editRateValue.replace(',', '.').replace(/[^\d.-]/g, '');
      const n = parseFloat(normalized);
      if (isNaN(n)) {
        return Alert.alert('Taxa inválida', 'Informe um número válido (ex: 13,75 ou 100).');
      }
      parsedRate = n;
    }

    const { error } = await supabase
      .from('investments')
      .update({
        name: trimmed,
        asset_class: editAssetClass,
        rate_type: editRateType,
        rate_value: parsedRate,
      })
      .eq('id', editingAsset.id);

    if (error) return Alert.alert('Erro ao editar ativo', error.message);

    // Monta o resumo exato do que foi alterado para registrar no histórico do ativo
    const changes: string[] = [];

    if (editingAsset.name !== trimmed) {
      changes.push(`Nome: "${editingAsset.name}" → "${trimmed}"`);
    }

    const oldClass = (editingAsset.asset_class || 'fixed_income') as AssetClass;
    if (oldClass !== editAssetClass) {
      const oldLabel = ASSET_CLASS_OPTIONS.find((c) => c.key === oldClass)?.label || oldClass;
      const newLabel = ASSET_CLASS_OPTIONS.find((c) => c.key === editAssetClass)?.label || editAssetClass;
      changes.push(`Classe: ${oldLabel} → ${newLabel}`);
    }

    const oldRateType = (editingAsset.rate_type || 'annual_pct') as RateType;
    const oldRateVal =
      editingAsset.rate_value !== null && editingAsset.rate_value !== undefined
        ? Number(editingAsset.rate_value)
        : null;

    if (oldRateType !== editRateType || oldRateVal !== parsedRate) {
      const formatSingleRate = (rt: RateType, val: number | null) => {
        if (val === null || val === undefined) return 'sem taxa';
        const numStr = String(val).replace('.', ',');
        if (rt === 'cdi_pct') return `${numStr}% do CDI`;
        if (rt === 'ipca_plus') return `IPCA + ${numStr}% a.a.`;
        if (rt === 'dividend_yield_pct') return `DY ${numStr}% a.a.`;
        if (rt === 'target_return_pct') return `Alvo ${numStr}% a.a.`;
        return `${numStr}% a.a.`;
      };
      changes.push(
        `Taxa: ${formatSingleRate(oldRateType, oldRateVal)} → ${formatSingleRate(editRateType, parsedRate)}`
      );
    }

    if (changes.length > 0) {
      const today = new Date().toISOString().slice(0, 10);
      const { error: txError } = await supabase.from('investment_transactions').insert({
        user_id: userId,
        investment_id: editingAsset.id,
        transaction_type: 'asset_edit',
        amount_cents: 0,
        notes: changes.join(' • '),
        transaction_date: today,
      });

      if (txError) {
        Alert.alert('Erro ao registrar no histórico', txError.message);
      }
    }

    setEditingAsset(null);
    fetchItems();
  }

  function confirmDeleteAsset(item: ItemRow) {
    Alert.alert('Excluir ativo', `Deseja excluir "${item.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('investments').delete().eq('id', item.id);
          if (error) {
            return Alert.alert(
              'Não foi possível excluir',
              'Este ativo pode já estar vinculado a alguma movimentação.'
            );
          }
          fetchItems();
        },
      },
    ]);
  }

  // --- Criar / Editar / Excluir Tipos de Movimentação ---
  async function handleAddTxType() {
    const trimmed = txTypeInput.trim();
    if (!trimmed) return Alert.alert('Atenção', 'Digite o nome do tipo de movimentação.');

    const code = slugifyCode(trimmed) || `tipo_${Date.now()}`;
    const { error } = await supabase
      .from('investment_transaction_types')
      .insert({ user_id: userId, name: trimmed, code });
    if (error) return Alert.alert('Erro ao adicionar tipo', error.message);

    setTxTypeInput('');
    fetchItems();
  }

  function openEditTxTypeModal(item: ItemRow) {
    setEditingTxType(item);
    setEditTxTypeName(item.name);
  }

  async function handleSaveEditTxType() {
    if (!editingTxType) return;
    const trimmed = editTxTypeName.trim();
    if (!trimmed) return Alert.alert('Atenção', 'Digite o nome do tipo de movimentação.');

    const { error } = await supabase
      .from('investment_transaction_types')
      .update({ name: trimmed })
      .eq('id', editingTxType.id);
    if (error) return Alert.alert('Erro ao editar tipo', error.message);

    setEditingTxType(null);
    fetchItems();
  }

  function confirmDeleteTxType(item: ItemRow) {
    Alert.alert('Excluir tipo', `Deseja excluir "${item.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase
            .from('investment_transaction_types')
            .delete()
            .eq('id', item.id);
          if (error) {
            return Alert.alert(
              'Não foi possível excluir',
              'Este tipo pode já estar vinculado a alguma movimentação.'
            );
          }
          fetchItems();
        },
      },
    ]);
  }

  async function toggleInvestments(val: boolean) {
    setHasInvestments(val);
    await supabase.from('profiles').update({ has_investments: val }).eq('id', userId);

    if (val) {
      const { data: existingCats } = await supabase
        .from('expense_categories')
        .select('id, name')
        .eq('user_id', userId);

      const hasInvestCategory = (existingCats || []).some(
        (c) => c.name.trim().toLowerCase() === 'investir'
      );

      if (!hasInvestCategory) {
        await supabase.from('expense_categories').insert({
          user_id: userId,
          name: 'Investir',
          has_dedicated_control: true,
        });
        if (section === 'expense_categories') {
          fetchItems();
        }
      }
    }

    onProfileUpdated();
  }

  const currentRateOptions = RATE_TYPES_BY_CLASS[assetClass];
  const currentRateMeta =
    currentRateOptions.find((r) => r.key === rateType) || currentRateOptions[0];

  const editRateOptions = RATE_TYPES_BY_CLASS[editAssetClass];
  const editRateMeta =
    editRateOptions.find((r) => r.key === editRateType) || editRateOptions[0];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Seletor de seção */}
      <View style={styles.pillsRow}>
        {[
          { key: 'expense_categories', label: 'Categorias' },
          { key: 'banks', label: 'Bancos' },
          { key: 'income_sources', label: 'Rendas' },
          { key: 'invest', label: 'Investir' },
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

      {section === 'invest' ? (
        <View style={{ gap: 16 }}>
          {/* Ativos de Investimento */}
          <RetroCard
            headerLabel="Novo ativo"
            headerBg={COLORS.accentPink}
            title="Ativos de Investimento"
            activeShadow
          >
            <RetroInput
              label="NOME DO ATIVO"
              placeholder="ex: Tesouro Selic, Caixinha Nubank, MXRF11"
              value={assetInput}
              onChangeText={setAssetInput}
            />

            <Text style={styles.fieldLabel}>CLASSE DO ATIVO</Text>
            <View style={styles.wrapRow}>
              {ASSET_CLASS_OPTIONS.map((cls) => (
                <Pressable
                  key={cls.key}
                  style={[styles.chip, assetClass === cls.key && styles.chipActive]}
                  onPress={() => {
                    setAssetClass(cls.key);
                    setRateType(RATE_TYPES_BY_CLASS[cls.key][0].key);
                  }}
                >
                  <Text style={styles.chipText}>{cls.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>TIPO DE TAXA / REFERÊNCIA</Text>
            <View style={styles.wrapRow}>
              {currentRateOptions.map((rt) => (
                <Pressable
                  key={rt.key}
                  style={[styles.chip, rateType === rt.key && styles.chipActive]}
                  onPress={() => setRateType(rt.key)}
                >
                  <Text style={styles.chipText}>{rt.label}</Text>
                </Pressable>
              ))}
            </View>

            <RetroInput
              label={`VALOR DA TAXA (${currentRateMeta.label})`}
              placeholder={currentRateMeta.placeholder}
              keyboardType="decimal-pad"
              value={rateValueInput}
              onChangeText={setRateValueInput}
            />

            <RetroButton
              label="+ ADICIONAR ATIVO"
              onPress={handleAddAsset}
              bg={COLORS.accentLime}
            />

            <View style={styles.listCol}>
              {assets.length === 0 ? (
                <Text style={styles.emptyText}>Nenhum ativo cadastrado.</Text>
              ) : (
                assets.map((item) => (
                  <View key={item.id} style={styles.rowCard}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.rowTitle}>{item.name}</Text>
                      <Text style={styles.rowSub}>
                        {formatRateLabel(item.asset_class, item.rate_type, item.rate_value)}
                      </Text>
                    </View>
                    <View style={styles.actions}>
                      <Pressable onPress={() => openEditAssetModal(item)}>
                        <Text style={styles.editText}>Editar</Text>
                      </Pressable>
                      <Pressable onPress={() => confirmDeleteAsset(item)}>
                        <Text style={styles.delText}>Excluir</Text>
                      </Pressable>
                    </View>
                  </View>
                ))
              )}
            </View>
          </RetroCard>

          {/* Tipos de Movimentação */}
          <RetroCard
            headerLabel="Novo tipo"
            headerBg={COLORS.accentLime}
            title="Tipos de Movimentação"
          >
            <RetroInput
              label="NOME DO TIPO"
              placeholder="ex: Retirada, Reinvestimento, Dividendo"
              value={txTypeInput}
              onChangeText={setTxTypeInput}
            />
            <RetroButton
              label="+ ADICIONAR TIPO"
              onPress={handleAddTxType}
              bg={COLORS.accentYellow}
            />

            <View style={styles.listCol}>
              {txTypes.length === 0 ? (
                <Text style={styles.emptyText}>
                  Nenhum tipo personalizado cadastrado ainda.
                </Text>
              ) : (
                txTypes.map((item) => (
                  <View key={item.id} style={styles.rowCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{item.name}</Text>
                    </View>
                    <View style={styles.actions}>
                      <Pressable onPress={() => openEditTxTypeModal(item)}>
                        <Text style={styles.editText}>Editar</Text>
                      </Pressable>
                      <Pressable onPress={() => confirmDeleteTxType(item)}>
                        <Text style={styles.delText}>Excluir</Text>
                      </Pressable>
                    </View>
                  </View>
                ))
              )}
            </View>
          </RetroCard>
        </View>
      ) : (
        <RetroCard
          headerLabel="Novo registro"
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

          <RetroButton
            label="+ ADICIONAR"
            onPress={handleAddItem}
            bg={COLORS.accentLime}
          />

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
                  <Pressable onPress={() => openEditModal(item)}>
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
      )}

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

      {/* Modal: Editar Categoria / Banco / Origem de Renda */}
      <Modal visible={Boolean(editingItem)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalInner}>
            <RetroCard
              headerLabel="Editar registro"
              headerBg={COLORS.accentYellow}
              title={
                section === 'expense_categories'
                  ? 'Editar categoria'
                  : section === 'banks'
                    ? 'Editar banco'
                    : 'Editar renda'
              }
              activeShadow
            >
              <RetroInput
                label="NOME"
                placeholder="Digite o nome..."
                value={editNameInput}
                onChangeText={setEditNameInput}
              />

              {section === 'expense_categories' && (
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Aba dedicada para esta categoria</Text>
                  <Switch
                    value={editDedicated}
                    onValueChange={setEditDedicated}
                    trackColor={{ false: '#CCC', true: COLORS.accentPink }}
                  />
                </View>
              )}

              <View style={styles.modalBtnRow}>
                <View style={{ flex: 1 }}>
                  <RetroButton
                    label="SALVAR"
                    onPress={handleSaveEditItem}
                    bg={COLORS.accentLime}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <RetroButton
                    label="CANCELAR"
                    onPress={() => setEditingItem(null)}
                    bg={COLORS.surface}
                  />
                </View>
              </View>
            </RetroCard>
          </View>
        </View>
      </Modal>

      {/* Modal: Editar Ativo de Investimento */}
      <Modal visible={Boolean(editingAsset)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalInner}>
            <RetroCard
              headerLabel="Editar ativo"
              headerBg={COLORS.accentYellow}
              title={editingAsset ? editingAsset.name : 'Ativo'}
              activeShadow
            >
              <RetroInput
                label="NOME DO ATIVO"
                placeholder="ex: Tesouro Selic, MXRF11"
                value={editAssetName}
                onChangeText={setEditAssetName}
              />

              <Text style={styles.fieldLabel}>CLASSE DO ATIVO</Text>
              <View style={styles.wrapRow}>
                {ASSET_CLASS_OPTIONS.map((cls) => (
                  <Pressable
                    key={cls.key}
                    style={[styles.chip, editAssetClass === cls.key && styles.chipActive]}
                    onPress={() => {
                      setEditAssetClass(cls.key);
                      setEditRateType(RATE_TYPES_BY_CLASS[cls.key][0].key);
                    }}
                  >
                    <Text style={styles.chipText}>{cls.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>TIPO DE TAXA / REFERÊNCIA</Text>
              <View style={styles.wrapRow}>
                {editRateOptions.map((rt) => (
                  <Pressable
                    key={rt.key}
                    style={[styles.chip, editRateType === rt.key && styles.chipActive]}
                    onPress={() => setEditRateType(rt.key)}
                  >
                    <Text style={styles.chipText}>{rt.label}</Text>
                  </Pressable>
                ))}
              </View>

              <RetroInput
                label={`VALOR DA TAXA (${editRateMeta.label})`}
                placeholder={editRateMeta.placeholder}
                keyboardType="decimal-pad"
                value={editRateValue}
                onChangeText={setEditRateValue}
              />

              <View style={styles.modalBtnRow}>
                <View style={{ flex: 1 }}>
                  <RetroButton
                    label="SALVAR"
                    onPress={handleSaveEditAsset}
                    bg={COLORS.accentLime}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <RetroButton
                    label="CANCELAR"
                    onPress={() => setEditingAsset(null)}
                    bg={COLORS.surface}
                  />
                </View>
              </View>
            </RetroCard>
          </View>
        </View>
      </Modal>

      {/* Modal: Editar Tipo de Movimentação */}
      <Modal visible={Boolean(editingTxType)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalInner}>
            <RetroCard
              headerLabel="Editar tipo"
              headerBg={COLORS.accentYellow}
              title="Editar tipo de movimentação"
              activeShadow
            >
              <RetroInput
                label="NOME DO TIPO"
                placeholder="ex: Retirada, Dividendo"
                value={editTxTypeName}
                onChangeText={setEditTxTypeName}
              />

              <View style={styles.modalBtnRow}>
                <View style={{ flex: 1 }}>
                  <RetroButton
                    label="SALVAR"
                    onPress={handleSaveEditTxType}
                    bg={COLORS.accentLime}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <RetroButton
                    label="CANCELAR"
                    onPress={() => setEditingTxType(null)}
                    bg={COLORS.surface}
                  />
                </View>
              </View>
            </RetroCard>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 18, paddingBottom: 36 },
  pillsRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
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
  pillText: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink },
  fieldLabel: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink, marginBottom: 6, marginTop: 4 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  switchLabel: { fontFamily: FONTS.bodySemiBold, fontSize: 13, color: COLORS.ink },
  listCol: { marginTop: 16, gap: 8 },
  emptyText: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.inkMuted, textAlign: 'center' },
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
  rowSub: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkMuted, marginTop: 2 },
  badge: { fontFamily: FONTS.monoBold, fontSize: 10, color: COLORS.accentPink, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 12 },
  editText: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.accentBlue },
  delText: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.accentRed },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35,31,32,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalInner: { width: '100%' },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
});