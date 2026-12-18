import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

type TxType = 'contribution' | 'withdrawal' | 'reinvestment' | 'yield';

const TX_LABELS: Record<TxType, string> = {
  contribution: 'Aporte',
  withdrawal: 'Retirada',
  reinvestment: 'Reinvestimento',
  yield: 'Rendimento / Dividendo',
};

interface InvestmentsScreenProps {
  userId: string;
}

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function parseCents(text: string) {
  const val = parseFloat(text.replace(/[^\d.,]/g, '').replace(',', '.'));
  return isNaN(val) ? 0 : Math.round(val * 100);
}

export function InvestmentsScreen({ userId }: InvestmentsScreenProps) {
  const [assets, setAssets] = useState<{ id: string; name: string }[]>([]);
  const [txs, setTxs] = useState<any[]>([]);

  // Novo ativo
  const [newAsset, setNewAsset] = useState('');

  // Nova movimentação
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [txType, setTxType] = useState<TxType>('contribution');
  const [amountInput, setAmountInput] = useState('');
  const [notesInput, setNotesInput] = useState('');

  async function loadData() {
    const [aRes, tRes] = await Promise.all([
      supabase.from('investments').select('id, name').eq('user_id', userId).order('name'),
      supabase
        .from('investment_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('transaction_date', { ascending: false }),
    ]);

    if (aRes.data) {
      setAssets(aRes.data);
      if (!selectedAssetId && aRes.data[0]) setSelectedAssetId(aRes.data[0].id);
    }
    setTxs(tRes.data || []);
  }

  useEffect(() => {
    loadData();
  }, [userId]);

  const totals = useMemo(() => {
    let contribution = 0;
    let withdrawal = 0;
    let reinvestment = 0;
    let yieldVal = 0;

    for (const t of txs) {
      const amt = Number(t.amount_cents);
      if (t.transaction_type === 'contribution') contribution += amt;
      if (t.transaction_type === 'withdrawal') withdrawal += amt;
      if (t.transaction_type === 'reinvestment') reinvestment += amt;
      if (t.transaction_type === 'yield') yieldVal += amt;
    }

    return {
      contribution,
      withdrawal,
      reinvestment,
      yieldVal,
      net: contribution + reinvestment - withdrawal,
    };
  }, [txs]);

  async function handleAddAsset() {
    const name = newAsset.trim();
    if (!name) return;
    const { error } = await supabase.from('investments').insert({ user_id: userId, name });
    if (error) return Alert.alert('Erro', error.message);
    setNewAsset('');
    loadData();
  }

  async function handleAddTx() {
    const cents = parseCents(amountInput);
    if (!selectedAssetId || cents <= 0) {
      return Alert.alert('Atenção', 'Selecione um ativo e informe um valor válido.');
    }

    const today = new Date().toISOString().slice(0, 10);
    const { error } = await supabase.from('investment_transactions').insert({
      user_id: userId,
      investment_id: selectedAssetId,
      transaction_type: txType,
      amount_cents: cents,
      notes: notesInput.trim() || null,
      transaction_date: today,
    });

    if (error) return Alert.alert('Erro', error.message);
    setAmountInput('');
    setNotesInput('');
    loadData();
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>CADERNETTA ROSA // INVESTIMENTOS</Text>

      <RetroCard
        headerLabel="Consolidado da carteira"
        headerBg={COLORS.accentPink}
        title={formatBRL(totals.net)}
        activeShadow
      >
        <View style={styles.grid}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>APORTES</Text>
            <Text style={styles.statVal}>{formatBRL(totals.contribution)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>RETIRADAS</Text>
            <Text style={styles.statVal}>{formatBRL(totals.withdrawal)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>REINVEST.</Text>
            <Text style={styles.statVal}>{formatBRL(totals.reinvestment)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>DIVIDENDOS</Text>
            <Text style={[styles.statVal, { color: COLORS.accentLime }]}>
              {formatBRL(totals.yieldVal)}
            </Text>
          </View>
        </View>
      </RetroCard>

      <View style={{ marginTop: 16 }}>
        <RetroCard headerLabel="Nova movimentação" headerBg={COLORS.accentLime} title="Registrar operação">
          <Text style={styles.fieldLabel}>ATIVO</Text>
          <View style={styles.wrapRow}>
            {assets.map((a) => (
              <Pressable
                key={a.id}
                style={[styles.chip, selectedAssetId === a.id && styles.chipActive]}
                onPress={() => setSelectedAssetId(a.id)}
              >
                <Text style={styles.chipText}>{a.name}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.fieldLabel}>TIPO DE MOVIMENTAÇÃO</Text>
          <View style={styles.wrapRow}>
            {(Object.keys(TX_LABELS) as TxType[]).map((k) => (
              <Pressable
                key={k}
                style={[styles.chip, txType === k && styles.chipActive]}
                onPress={() => setTxType(k)}
              >
                <Text style={styles.chipText}>{TX_LABELS[k]}</Text>
              </Pressable>
            ))}
          </View>

          <RetroInput
            label="VALOR (R$)"
            placeholder="0,00"
            keyboardType="decimal-pad"
            value={amountInput}
            onChangeText={setAmountInput}
          />
          <RetroInput
            label="OBSERVAÇÃO (OPCIONAL)"
            placeholder="ex: Dividendos de dezembro"
            value={notesInput}
            onChangeText={setNotesInput}
          />
          <RetroButton label="REGISTRAR MOVIMENTAÇÃO" onPress={handleAddTx} bg={COLORS.accentYellow} />
        </RetroCard>
      </View>

      <View style={{ marginTop: 16 }}>
        <RetroCard headerLabel="Carteira" headerBg={COLORS.ink} headerTextColor={COLORS.white} title="Cadastrar novo ativo">
          <RetroInput
            label="NOME DO ATIVO"
            placeholder="ex: Tesouro Selic, MXRF11"
            value={newAsset}
            onChangeText={setNewAsset}
          />
          <RetroButton label="+ ADICIONAR ATIVO" onPress={handleAddAsset} bg={COLORS.accentPinkSoft} />
        </RetroCard>
      </View>

      <Text style={styles.sectionTitle}>HISTÓRICO ({txs.length})</Text>
      {txs.map((t) => {
        const assetName = assets.find((a) => a.id === t.investment_id)?.name || 'Ativo';
        return (
          <View key={t.id} style={styles.txRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.txTitle}>{assetName} • {TX_LABELS[t.transaction_type as TxType]}</Text>
              <Text style={styles.txMeta}>{t.transaction_date}{t.notes ? ` • ${t.notes}` : ''}</Text>
            </View>
            <Text style={styles.txAmount}>{formatBRL(Number(t.amount_cents))}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 18, paddingBottom: 36 },
  brand: { fontFamily: FONTS.monoBold, fontSize: 13, color: COLORS.ink, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statBox: {
    width: '47%',
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    backgroundColor: COLORS.surface,
    padding: 8,
  },
  statLabel: { fontFamily: FONTS.monoBold, fontSize: 10, color: COLORS.inkMuted },
  statVal: { fontFamily: FONTS.monoBold, fontSize: 13, color: COLORS.ink, marginTop: 2 },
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
  sectionTitle: { fontFamily: FONTS.monoBold, fontSize: 12, color: COLORS.ink, marginTop: 18, marginBottom: 8 },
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
  txTitle: { fontFamily: FONTS.bodySemiBold, fontSize: 13, color: COLORS.ink },
  txMeta: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkMuted, marginTop: 2 },
  txAmount: { fontFamily: FONTS.monoBold, fontSize: 13, color: COLORS.ink },
});