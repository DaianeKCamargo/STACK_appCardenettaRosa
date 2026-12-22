import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  Modal,
} from 'react-native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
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

interface AssetRow {
  id: string;
  name: string;
  current_value_cents: number | null;
  asset_class: AssetClass | null;
  rate_type: RateType | null;
  rate_value: number | null;
}

interface TxTypeOption {
  code: string;
  name: string;
}

const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  fixed_income: 'Renda Fixa',
  stocks: 'Ações',
  reits: 'FIIs',
  crypto: 'Cripto',
};

const DEFAULT_TX_LABELS: Record<string, string> = {
  contribution: 'Aporte (Entrada)',
  withdrawal: 'Retirada (Saída)',
  reinvestment: 'Reinvestimento',
  yield: 'Rendimento / Dividendo',
  value_update: 'Atualização de valor',
  asset_edit: 'Edição do ativo',
};

const TX_BADGE_COLORS: Record<string, string> = {
  contribution: COLORS.accentLime,
  withdrawal: '#F4B6B6',
  reinvestment: COLORS.accentYellow,
  yield: '#B8E0D2',
  value_update: COLORS.accentPinkSoft,
  asset_edit: '#D9E4F5',
};

const DEFAULT_MANUAL_TYPES: TxTypeOption[] = [
  { code: 'withdrawal', name: 'Retirada' },
  { code: 'reinvestment', name: 'Reinvestimento' },
  { code: 'yield', name: 'Rendimento / Dividendo' },
];

interface InvestmentsScreenProps {
  userId: string;
}

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatPct(value: number) {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1).replace('.', ',')}%`;
}

function formatRateBadge(asset: AssetRow) {
  const cls = ASSET_CLASS_LABELS[asset.asset_class || 'fixed_income'];
  if (asset.rate_value === null || asset.rate_value === undefined) return cls;
  const numStr = String(asset.rate_value).replace('.', ',');
  if (asset.rate_type === 'cdi_pct') return `${cls} • ${numStr}% do CDI`;
  if (asset.rate_type === 'ipca_plus') return `${cls} • IPCA + ${numStr}% a.a.`;
  if (asset.rate_type === 'dividend_yield_pct') return `${cls} • DY ${numStr}% a.a.`;
  if (asset.rate_type === 'target_return_pct') return `${cls} • Alvo ${numStr}% a.a.`;
  return `${cls} • ${numStr}% a.a.`;
}

function parseCents(text: string) {
  const val = parseFloat(text.replace(/[^\d.,]/g, '').replace(',', '.'));
  return isNaN(val) ? 0 : Math.round(val * 100);
}

export function InvestmentsScreen({ userId }: InvestmentsScreenProps) {
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [customTypes, setCustomTypes] = useState<TxTypeOption[]>([]);
  const [txs, setTxs] = useState<any[]>([]);

  // Faixa retrátil de Nova Movimentação no topo
  const [showNewTx, setShowNewTx] = useState(false);

  // Nova movimentação (sem Aporte, pois ele entra via Despesas)
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [txType, setTxType] = useState<string>('withdrawal');
  const [amountInput, setAmountInput] = useState('');
  const [notesInput, setNotesInput] = useState('');

  // Modal de atualização do Valor Atual do ativo
  const [editingAsset, setEditingAsset] = useState<AssetRow | null>(null);
  const [currentValueInput, setCurrentValueInput] = useState('');
  const [savingValue, setSavingValue] = useState(false);

  // Modal de Histórico filtrado por Ativo
  const [historyAssetId, setHistoryAssetId] = useState<string | null>(null);

  async function loadData() {
    const [aRes, tRes, typesRes] = await Promise.all([
      supabase
        .from('investments')
        .select('id, name, current_value_cents, asset_class, rate_type, rate_value')
        .eq('user_id', userId)
        .order('name'),
      supabase
        .from('investment_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('investment_transaction_types')
        .select('code, name')
        .eq('user_id', userId)
        .order('name'),
    ]);

    if (aRes.data) {
      setAssets(aRes.data as AssetRow[]);
      if (!selectedAssetId && aRes.data[0]) setSelectedAssetId(aRes.data[0].id);
    }
    setTxs(tRes.data || []);

    if (!typesRes.error && typesRes.data && typesRes.data.length > 0) {
      const filtered = typesRes.data.filter(
        (t) =>
          t.code !== 'contribution' &&
          t.code !== 'value_update' &&
          t.code !== 'asset_edit'
      );
      setCustomTypes(filtered);
      if (filtered[0] && !filtered.some((t) => t.code === txType)) {
        setTxType(filtered[0].code);
      }
    } else {
      setCustomTypes([]);
    }
  }

  useEffect(() => {
    loadData();
  }, [userId]);

  const manualTypeOptions = useMemo<TxTypeOption[]>(() => {
    return customTypes.length > 0 ? customTypes : DEFAULT_MANUAL_TYPES;
  }, [customTypes]);

  const txLabelMap = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = { ...DEFAULT_TX_LABELS };
    for (const opt of customTypes) {
      map[opt.code] = opt.name;
    }
    return map;
  }, [customTypes]);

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

    const netInvested = contribution + reinvestment - withdrawal;

    return {
      contribution,
      withdrawal,
      reinvestment,
      yieldVal,
      netInvested,
    };
  }, [txs]);

  const assetStats = useMemo(() => {
    const list = assets.map((asset) => {
      let contribution = 0;
      let withdrawal = 0;
      let reinvestment = 0;
      let yieldVal = 0;
      let txCount = 0;

      for (const t of txs) {
        if (t.investment_id !== asset.id) continue;
        txCount += 1;
        const amt = Number(t.amount_cents);
        if (t.transaction_type === 'contribution') contribution += amt;
        if (t.transaction_type === 'withdrawal') withdrawal += amt;
        if (t.transaction_type === 'reinvestment') reinvestment += amt;
        if (t.transaction_type === 'yield') yieldVal += amt;
      }

      const investedCents = Math.max(0, contribution + reinvestment - withdrawal);
      const hasCurrentValue =
        asset.current_value_cents !== null && asset.current_value_cents !== undefined;
      const currentValueCents = hasCurrentValue
        ? Number(asset.current_value_cents)
        : investedCents;

      const appreciationCents = hasCurrentValue ? currentValueCents - investedCents : 0;
      const appreciationPct =
        hasCurrentValue && investedCents > 0
          ? (appreciationCents / investedCents) * 100
          : 0;

      const yocPct = investedCents > 0 ? (yieldVal / investedCents) * 100 : 0;
      const totalReturnCents = appreciationCents + yieldVal;
      const totalReturnPct =
        investedCents > 0 ? (totalReturnCents / investedCents) * 100 : 0;

      const isDirectAnnualPct =
        asset.rate_value !== null &&
        asset.rate_value !== undefined &&
        (asset.rate_type === 'annual_pct' ||
          asset.rate_type === 'dividend_yield_pct' ||
          asset.rate_type === 'target_return_pct');

      const targetAnnualCents =
        isDirectAnnualPct && investedCents > 0
          ? Math.round(investedCents * (Number(asset.rate_value) / 100))
          : null;

      let status: 'POSITIVO' | 'ATENÇÃO' | 'REVISAR' | 'BATEU A TAXA' = 'ATENÇÃO';
      let statusBg = COLORS.accentYellow;
      if (isDirectAnnualPct && asset.rate_value !== null && investedCents > 0) {
        const comparedPct =
          asset.rate_type === 'dividend_yield_pct' ? yocPct : totalReturnPct;
        if (comparedPct >= Number(asset.rate_value)) {
          status = 'BATEU A TAXA';
          statusBg = COLORS.accentLime;
        } else if (totalReturnCents < 0) {
          status = 'REVISAR';
          statusBg = '#F4B6B6';
        }
      } else if (totalReturnCents > 0) {
        status = 'POSITIVO';
        statusBg = COLORS.accentLime;
      } else if (totalReturnCents < 0) {
        status = 'REVISAR';
        statusBg = '#F4B6B6';
      }

      return {
        asset,
        investedCents,
        currentValueCents,
        hasCurrentValue,
        yieldVal,
        appreciationCents,
        appreciationPct,
        yocPct,
        totalReturnCents,
        totalReturnPct,
        targetAnnualCents,
        status,
        statusBg,
        txCount,
      };
    });

    const totalCurrentPortfolio = list.reduce((sum, s) => sum + s.currentValueCents, 0);

    return {
      totalCurrentPortfolio,
      items: list.map((s) => ({
        ...s,
        allocationPct:
          totalCurrentPortfolio > 0
            ? (s.currentValueCents / totalCurrentPortfolio) * 100
            : 0,
      })),
    };
  }, [assets, txs]);

  const highlights = useMemo(() => {
    const withInvested = assetStats.items.filter((i) => i.investedCents > 0);
    if (withInvested.length === 0) return { bestYield: null, bestGrowth: null };

    const bestYield = [...withInvested].sort((a, b) => b.yocPct - a.yocPct)[0];
    const withCurrentVal = withInvested.filter((i) => i.hasCurrentValue);
    const bestGrowth =
      withCurrentVal.length > 0
        ? [...withCurrentVal].sort((a, b) => b.appreciationPct - a.appreciationPct)[0]
        : null;

    return {
      bestYield: bestYield && bestYield.yieldVal > 0 ? bestYield : null,
      bestGrowth,
    };
  }, [assetStats]);

  // Dados do ativo aberto no modal de histórico
  const selectedHistoryStat = useMemo(
    () => assetStats.items.find((i) => i.asset.id === historyAssetId) || null,
    [assetStats, historyAssetId]
  );

  const selectedHistoryTxs = useMemo(
    () => (historyAssetId ? txs.filter((t) => t.investment_id === historyAssetId) : []),
    [txs, historyAssetId]
  );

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
    setShowNewTx(false);
    loadData();
  }

  function openValueModal(asset: AssetRow) {
    setEditingAsset(asset);
    setCurrentValueInput(
      asset.current_value_cents !== null && asset.current_value_cents !== undefined
        ? (Number(asset.current_value_cents) / 100).toFixed(2).replace('.', ',')
        : ''
    );
  }

  async function handleSaveCurrentValue() {
    if (!editingAsset) return;
    const cents = parseCents(currentValueInput);
    if (cents < 0) {
      return Alert.alert('Valor inválido', 'Informe um valor igual ou maior que zero.');
    }

    setSavingValue(true);
    const { error } = await supabase
      .from('investments')
      .update({ current_value_cents: cents })
      .eq('id', editingAsset.id);

    if (error) {
      setSavingValue(false);
      return Alert.alert('Erro ao atualizar valor', error.message);
    }

    // Registra a atualização no histórico do ativo
    const today = new Date().toISOString().slice(0, 10);
    await supabase.from('investment_transactions').insert({
      user_id: userId,
      investment_id: editingAsset.id,
      transaction_type: 'value_update',
      amount_cents: cents,
      notes: 'Valor atual informado manualmente',
      transaction_date: today,
    });

    setSavingValue(false);
    setEditingAsset(null);
    setCurrentValueInput('');
    loadData();
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Faixa retrátil de Nova Movimentação no topo */}
      <View style={styles.accordionWrapper}>
        <Pressable
          style={[styles.accordionHeader, showNewTx && styles.accordionHeaderOpen]}
          onPress={() => setShowNewTx((prev) => !prev)}
        >
          <View style={styles.accordionTitleRow}>
            <FontAwesome name="plus-circle" size={14} color={COLORS.ink} />
            <Text style={styles.accordionTitle}>NOVA MOVIMENTAÇÃO</Text>
          </View>
          <FontAwesome
            name={showNewTx ? 'chevron-up' : 'chevron-down'}
            size={13}
            color={COLORS.ink}
          />
        </Pressable>

        {showNewTx && (
          <View style={styles.accordionBody}>
            <RetroCard
              headerLabel="Registrar operação"
              headerBg={COLORS.accentLime}
              title="Nova movimentação"
            >
              <Text style={styles.hintText}>
                Para registrar um novo aporte, lance uma despesa na categoria &quot;Investir&quot;.
                Gerencie seus ativos e taxas em Ajustes &gt; Investir.
              </Text>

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
                {manualTypeOptions.map((opt) => (
                  <Pressable
                    key={opt.code}
                    style={[styles.chip, txType === opt.code && styles.chipActive]}
                    onPress={() => setTxType(opt.code)}
                  >
                    <Text style={styles.chipText}>{opt.name}</Text>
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
              <RetroButton
                label="REGISTRAR MOVIMENTAÇÃO"
                onPress={handleAddTx}
                bg={COLORS.accentYellow}
              />
            </RetroCard>
          </View>
        )}
      </View>

      {/* Consolidado da Carteira */}
      <RetroCard
        headerLabel="Patrimônio atual consolidado"
        headerBg={COLORS.accentPink}
        title={formatBRL(assetStats.totalCurrentPortfolio)}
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

      {/* Destaques Rápidos de Decisão */}
      {(highlights.bestYield || highlights.bestGrowth) && (
        <View style={styles.highlightRow}>
          {highlights.bestYield && (
            <View style={styles.highlightCard}>
              <Text style={styles.highlightLabel}>MELHOR DIVIDENDO (YoC)</Text>
              <Text style={styles.highlightName} numberOfLines={1}>
                {highlights.bestYield.asset.name}
              </Text>
              <Text style={[styles.highlightVal, { color: COLORS.accentLime }]}>
                {formatPct(highlights.bestYield.yocPct)}
              </Text>
            </View>
          )}
          {highlights.bestGrowth && (
            <View style={styles.highlightCard}>
              <Text style={styles.highlightLabel}>MAIOR VALORIZAÇÃO</Text>
              <Text style={styles.highlightName} numberOfLines={1}>
                {highlights.bestGrowth.asset.name}
              </Text>
              <Text
                style={[
                  styles.highlightVal,
                  {
                    color:
                      highlights.bestGrowth.appreciationCents >= 0
                        ? COLORS.accentLime
                        : COLORS.accentRed,
                  },
                ]}
              >
                {formatPct(highlights.bestGrowth.appreciationPct)}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Desempenho por Ativo (clicável para abrir histórico filtrado) */}
      <Text style={styles.sectionTitle}>MEUS ATIVOS ({assetStats.items.length})</Text>
      <Text style={styles.sectionHint}>Toque em um ativo para ver todo o histórico de entradas, saídas, dividendos e atualizações.</Text>
      {assetStats.items.length === 0 ? (
        <Text style={styles.emptyText}>
          Nenhum ativo cadastrado ainda. Adicione em Ajustes &gt; Investir.
        </Text>
      ) : (
        assetStats.items.map((item) => (
          <Pressable
            key={item.asset.id}
            style={styles.assetCard}
            onPress={() => setHistoryAssetId(item.asset.id)}
          >
            <View style={styles.assetHeader}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.assetName}>{item.asset.name}</Text>
                <Text style={styles.assetBadgeLine}>
                  {formatRateBadge(item.asset)}
                </Text>
                <Text style={styles.assetAlloc}>
                  {item.allocationPct.toFixed(1).replace('.', ',')}% da carteira • {item.txCount} {item.txCount === 1 ? 'registro' : 'registros'}
                </Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: item.statusBg }]}>
                <Text style={styles.statusText}>{item.status}</Text>
              </View>
            </View>

            <View style={styles.assetMetricsGrid}>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>INVESTIDO</Text>
                <Text style={styles.metricVal}>{formatBRL(item.investedCents)}</Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>VALOR ATUAL</Text>
                <Text style={styles.metricVal}>
                  {item.hasCurrentValue ? formatBRL(item.currentValueCents) : 'Não informado'}
                </Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>VALORIZAÇÃO</Text>
                <Text
                  style={[
                    styles.metricVal,
                    item.hasCurrentValue && {
                      color:
                        item.appreciationCents > 0
                          ? COLORS.accentLime
                          : item.appreciationCents < 0
                            ? COLORS.accentRed
                            : COLORS.ink,
                    },
                  ]}
                >
                  {item.hasCurrentValue
                    ? `${formatBRL(item.appreciationCents)} (${formatPct(item.appreciationPct)})`
                    : '--'}
                </Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>DIVIDENDOS (YoC)</Text>
                <Text style={[styles.metricVal, { color: COLORS.accentLime }]}>
                  {formatBRL(item.yieldVal)} ({formatPct(item.yocPct)})
                </Text>
              </View>
            </View>

            {item.targetAnnualCents !== null && (
              <View style={styles.targetRow}>
                <Text style={styles.targetLabel}>META ANUAL (TAXA INFORMADA)</Text>
                <Text style={styles.targetVal}>{formatBRL(item.targetAnnualCents)}/ano</Text>
              </View>
            )}

            <View style={styles.returnBar}>
              <Text style={styles.returnLabel}>RETORNO TOTAL REAL</Text>
              <Text
                style={[
                  styles.returnVal,
                  {
                    color:
                      item.totalReturnCents > 0
                        ? COLORS.accentLime
                        : item.totalReturnCents < 0
                          ? COLORS.accentRed
                          : COLORS.ink,
                  },
                ]}
              >
                {formatBRL(item.totalReturnCents)} ({formatPct(item.totalReturnPct)})
              </Text>
            </View>

            <View style={styles.cardFooterActions}>
              <Pressable
                style={[styles.updateValueBtn, { flex: 1 }]}
                onPress={(e) => {
                  e.stopPropagation();
                  openValueModal(item.asset);
                }}
              >
                <FontAwesome name="pencil" size={11} color={COLORS.ink} />
                <Text style={styles.updateValueText}>
                  {item.hasCurrentValue ? 'Atualizar valor' : 'Informar valor'}
                </Text>
              </Pressable>
              <View style={styles.historyLinkPill}>
                <FontAwesome name="list-ul" size={11} color={COLORS.ink} />
                <Text style={styles.updateValueText}>Histórico</Text>
              </View>
            </View>
          </Pressable>
        ))
      )}

      {/* Modal: Histórico filtrado do Ativo */}
      <Modal visible={Boolean(historyAssetId)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.historyModalInner}>
            <RetroCard
              headerLabel="Histórico do ativo"
              headerBg={COLORS.accentLime}
              title={selectedHistoryStat ? selectedHistoryStat.asset.name : 'Ativo'}
              activeShadow
            >
              {selectedHistoryStat && (
                <View style={styles.modalSummaryRow}>
                  <View style={styles.modalSummaryBox}>
                    <Text style={styles.metricLabel}>INVESTIDO</Text>
                    <Text style={styles.modalSummaryVal}>
                      {formatBRL(selectedHistoryStat.investedCents)}
                    </Text>
                  </View>
                  <View style={styles.modalSummaryBox}>
                    <Text style={styles.metricLabel}>ATUAL</Text>
                    <Text style={styles.modalSummaryVal}>
                      {selectedHistoryStat.hasCurrentValue
                        ? formatBRL(selectedHistoryStat.currentValueCents)
                        : '--'}
                    </Text>
                  </View>
                  <View style={styles.modalSummaryBox}>
                    <Text style={styles.metricLabel}>DIVIDENDOS</Text>
                    <Text style={[styles.modalSummaryVal, { color: COLORS.accentLime }]}>
                      {formatBRL(selectedHistoryStat.yieldVal)}
                    </Text>
                  </View>
                </View>
              )}

              <ScrollView style={styles.historyScroll}>
                {selectedHistoryTxs.length === 0 ? (
                  <Text style={styles.emptyText}>
                    Nenhuma movimentação registrada para este ativo ainda.
                  </Text>
                ) : (
                  selectedHistoryTxs.map((t) => {
                    const label = txLabelMap[t.transaction_type] || t.transaction_type;
                    const badgeBg = TX_BADGE_COLORS[t.transaction_type] || COLORS.accentPinkSoft;
                    const isOut = t.transaction_type === 'withdrawal';
                    const isEdit = t.transaction_type === 'asset_edit';
                    return (
                      <View key={t.id} style={styles.historyRow}>
                        <View style={{ flex: 1, paddingRight: isEdit ? 0 : 8 }}>
                          <View
                            style={[styles.txTypeTag, { backgroundColor: badgeBg }]}
                          >
                            <Text style={styles.txTypeTagText}>{label}</Text>
                          </View>
                          <Text style={styles.txMeta}>
                            {t.transaction_date}
                            {t.notes ? ` • ${t.notes}` : ''}
                          </Text>
                        </View>
                        {!isEdit && (
                          <Text
                            style={[
                              styles.txAmount,
                              isOut && { color: COLORS.accentRed },
                            ]}
                          >
                            {isOut ? '- ' : ''}
                            {formatBRL(Number(t.amount_cents))}
                          </Text>
                        )}
                      </View>
                    );
                  })
                )}
              </ScrollView>

              <View style={{ marginTop: 12 }}>
                <RetroButton
                  label="FECHAR"
                  onPress={() => setHistoryAssetId(null)}
                  bg={COLORS.accentPinkSoft}
                />
              </View>
            </RetroCard>
          </View>
        </View>
      </Modal>

      {/* Modal: Atualizar valor atual do ativo */}
      <Modal visible={Boolean(editingAsset)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalInner}>
            <RetroCard
              headerLabel="Valor de mercado"
              headerBg={COLORS.accentPink}
              title={editingAsset ? editingAsset.name : 'Ativo'}
              activeShadow
            >
              <Text style={styles.hintText}>
                Informe quanto este ativo vale hoje na sua corretora. O valor também ficará salvo no histórico do ativo.
              </Text>
              <RetroInput
                label="VALOR ATUAL (R$)"
                placeholder="0,00"
                keyboardType="decimal-pad"
                value={currentValueInput}
                onChangeText={setCurrentValueInput}
              />
              <View style={styles.modalBtnRow}>
                <View style={{ flex: 1 }}>
                  <RetroButton
                    label={savingValue ? 'SALVANDO...' : 'SALVAR'}
                    onPress={handleSaveCurrentValue}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 18, paddingBottom: 36 },
  accordionWrapper: { marginBottom: 14 },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.accentLime,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  accordionHeaderOpen: {
    marginBottom: 10,
  },
  accordionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accordionTitle: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: COLORS.ink,
  },
  accordionBody: {
    marginBottom: 4,
  },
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
  highlightRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  highlightCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 10,
  },
  highlightLabel: { fontFamily: FONTS.monoBold, fontSize: 9, color: COLORS.inkMuted },
  highlightName: { fontFamily: FONTS.bodySemiBold, fontSize: 13, color: COLORS.ink, marginTop: 2 },
  highlightVal: { fontFamily: FONTS.monoBold, fontSize: 14, marginTop: 2 },
  sectionTitle: { fontFamily: FONTS.monoBold, fontSize: 12, color: COLORS.ink, marginTop: 18, marginBottom: 4 },
  sectionHint: { fontFamily: FONTS.body, fontSize: 11, color: COLORS.inkMuted, marginBottom: 10 },
  emptyText: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.inkMuted, textAlign: 'center', marginVertical: 12 },
  assetCard: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    padding: 12,
    marginBottom: 10,
  },
  assetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  assetName: { fontFamily: FONTS.monoBold, fontSize: 14, color: COLORS.ink },
  assetBadgeLine: { fontFamily: FONTS.monoBold, fontSize: 10, color: COLORS.accentPink, marginTop: 2 },
  assetAlloc: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkMuted, marginTop: 2 },
  statusBadge: {
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusText: { fontFamily: FONTS.monoBold, fontSize: 9, color: COLORS.ink },
  assetMetricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  metricCell: { width: '48%' },
  metricLabel: { fontFamily: FONTS.monoBold, fontSize: 9, color: COLORS.inkMuted },
  metricVal: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink, marginTop: 2 },
  targetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.accentPinkSoft,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 8,
  },
  targetLabel: { fontFamily: FONTS.monoBold, fontSize: 9, color: COLORS.ink },
  targetVal: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink },
  returnBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#E6DEC8',
    paddingTop: 8,
    marginBottom: 8,
  },
  returnLabel: { fontFamily: FONTS.monoBold, fontSize: 10, color: COLORS.inkMuted },
  returnVal: { fontFamily: FONTS.monoBold, fontSize: 12 },
  cardFooterActions: { flexDirection: 'row', gap: 8 },
  updateValueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    backgroundColor: COLORS.accentPinkSoft,
    paddingVertical: 7,
  },
  historyLinkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: BORDERS.width,
    borderColor: COLORS.ink,
    borderRadius: BORDERS.radius,
    backgroundColor: COLORS.accentYellow,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  updateValueText: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink },
  hintText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: COLORS.inkMuted,
    marginBottom: 10,
  },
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35,31,32,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalInner: { width: '100%' },
  historyModalInner: { width: '100%', maxHeight: '82%' },
  modalSummaryRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  modalSummaryBox: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 4,
    padding: 6,
  },
  modalSummaryVal: { fontFamily: FONTS.monoBold, fontSize: 11, color: COLORS.ink, marginTop: 2 },
  historyScroll: { maxHeight: 320 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 4,
    padding: 10,
    marginBottom: 8,
  },
  txTypeTag: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginBottom: 4,
  },
  txTypeTagText: { fontFamily: FONTS.monoBold, fontSize: 9, color: COLORS.ink },
  txMeta: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.inkMuted },
  txAmount: { fontFamily: FONTS.monoBold, fontSize: 13, color: COLORS.ink },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
});