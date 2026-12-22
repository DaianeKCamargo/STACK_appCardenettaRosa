import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    Pressable,
    Alert,
    Switch,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { COLORS, FONTS, BORDERS } from '../theme/tokens';
import { RetroCard } from '../components/RetroCard';
import { RetroInput } from '../components/RetroInput';
import { RetroButton } from '../components/RetroButton';

interface CategoryDraft {
    name: string;
    hasDedicatedControl: boolean;
}

interface OnboardingScreenProps {
    userId: string;
    onComplete: () => void;
}

export function OnboardingScreen({ userId, onComplete }: OnboardingScreenProps) {
    const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
    const [saving, setSaving] = useState(false);

    // Etapa 1: Bancos
    const [bankInput, setBankInput] = useState('');
    const [banks, setBanks] = useState<string[]>(['Nubank', 'Carteira']);

    // Etapa 2: Origens de Renda
    const [incomeInput, setIncomeInput] = useState('');
    const [incomeSources, setIncomeSources] = useState<string[]>(['Salário', 'Extra']);

    // Etapa 3: Categorias de Despesa
    const [catInput, setCatInput] = useState('');
    const [catDedicated, setCatDedicated] = useState(false);
    const [categories, setCategories] = useState<CategoryDraft[]>([
        { name: 'Alimentação', hasDedicatedControl: false },
        { name: 'Moradia', hasDedicatedControl: false },
        { name: 'Cartão / Assinaturas', hasDedicatedControl: true },
    ]);

    // Etapa 4: Investimentos
    const [hasInvestments, setHasInvestments] = useState(false);
    const [invInput, setInvInput] = useState('');
    const [investments, setInvestments] = useState<string[]>([]);

    function addItem(value: string, list: string[], setter: (v: string[]) => void, clear: () => void) {
        const trimmed = value.trim();
        if (!trimmed) return;
        if (list.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
            return Alert.alert('Item duplicado', 'Esse nome já foi adicionado na lista.');
        }
        setter([...list, trimmed]);
        clear();
    }

    function addCategory() {
        const trimmed = catInput.trim();
        if (!trimmed) return;
        if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
            return Alert.alert('Categoria duplicada', 'Essa categoria já está na lista.');
        }
        setCategories([...categories, { name: trimmed, hasDedicatedControl: catDedicated }]);
        setCatInput('');
        setCatDedicated(false);
    }

    async function handleFinishOnboarding() {
        if (banks.length === 0 || incomeSources.length === 0 || categories.length === 0) {
            return Alert.alert(
                'Configuração incompleta',
                'Cadastre pelo menos 1 banco, 1 origem de renda e 1 categoria.'
            );
        }

        setSaving(true);
        try {
            // 1. Insere Bancos
            const { error: banksErr } = await supabase.from('banks').insert(
                banks.map((name) => ({ user_id: userId, name }))
            );
            if (banksErr) throw banksErr;

            // 2. Insere Origens de Renda
            const { error: incErr } = await supabase.from('income_sources').insert(
                incomeSources.map((name) => ({ user_id: userId, name }))
            );
            if (incErr) throw incErr;

            // 3. Prepara categorias (se Investimentos estiver ativado, garante a categoria "Investir")
            const finalCategories = [...categories];
            if (
                hasInvestments &&
                !finalCategories.some((c) => c.name.trim().toLowerCase() === 'investir')
            ) {
                finalCategories.push({ name: 'Investir', hasDedicatedControl: true });
            }

            // Insere Categorias de Despesa
            const { error: catErr } = await supabase.from('expense_categories').insert(
                finalCategories.map((c) => ({
                    user_id: userId,
                    name: c.name,
                    has_dedicated_control: c.hasDedicatedControl,
                }))
            );
            if (catErr) throw catErr;

            // 4. Insere Investimentos (se ativado e houver ativos)
            if (hasInvestments && investments.length > 0) {
                const { error: invErr } = await supabase.from('investments').insert(
                    investments.map((name) => ({ user_id: userId, name }))
                );
                if (invErr) throw invErr;
            }

            // 5. Atualiza perfil marcando onboarding concluído
            const { error: profErr } = await supabase
                .from('profiles')
                .update({
                    has_investments: hasInvestments,
                    onboarding_completed: true,
                })
                .eq('id', userId);
            if (profErr) throw profErr;

            onComplete();
        } catch (err: any) {
            Alert.alert('Erro ao salvar', err.message);
        } finally {
            setSaving(false);
        }
    }

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            {/* Indicador de progresso */}
            <View style={styles.progressRow}>
                {[1, 2, 3, 4].map((num) => (
                    <View
                        key={num}
                        style={[
                            styles.progressDot,
                            step >= num && { backgroundColor: COLORS.accentPink },
                        ]}
                    >
                        <Text style={styles.progressText}>{num}</Text>
                    </View>
                ))}
            </View>

            {step === 1 && (
                <RetroCard
                    headerLabel="Passo 1 de 4 • Contas"
                    headerBg={COLORS.accentPink}
                    title="Seus Bancos e Carteiras"
                    activeShadow
                >
                    <Text style={styles.helper}>
                        Adicione onde seu dinheiro fica movimentado (ex.: Nubank, Itaú, Dinheiro).
                    </Text>
                    <RetroInput
                        label="NOME DO BANCO / CONTA"
                        placeholder="ex: Inter"
                        value={bankInput}
                        onChangeText={setBankInput}
                    />
                    <RetroButton
                        label="+ ADICIONAR BANCO"
                        onPress={() => addItem(bankInput, banks, setBanks, () => setBankInput(''))}
                        bg={COLORS.accentPinkSoft}
                    />

                    <View style={styles.tagsWrap}>
                        {banks.map((b) => (
                            <Pressable
                                key={b}
                                style={styles.tag}
                                onPress={() => setBanks(banks.filter((item) => item !== b))}
                            >
                                <Text style={styles.tagText}>{b}  ✕</Text>
                            </Pressable>
                        ))}
                    </View>

                    <View style={styles.navRow}>
                        <RetroButton
                            label="PRÓXIMO: RENDAS ->"
                            onPress={() => setStep(2)}
                            bg={COLORS.accentLime}
                        />
                    </View>
                </RetroCard>
            )}

            {step === 2 && (
                <RetroCard
                    headerLabel="Passo 2 de 4 • Entradas"
                    headerBg={COLORS.accentPink}
                    title="Origens de Renda"
                    activeShadow
                >
                    <Text style={styles.helper}>
                        Cadastre de onde vêm suas entradas (ex.: Salário, Freelas, Vendas).
                    </Text>
                    <RetroInput
                        label="ORIGEM DE RENDA"
                        placeholder="ex: Bolsa / Projeto"
                        value={incomeInput}
                        onChangeText={setIncomeInput}
                    />
                    <RetroButton
                        label="+ ADICIONAR ORIGEM"
                        onPress={() =>
                            addItem(incomeInput, incomeSources, setIncomeSources, () => setIncomeInput(''))
                        }
                        bg={COLORS.accentPinkSoft}
                    />

                    <View style={styles.tagsWrap}>
                        {incomeSources.map((src) => (
                            <Pressable
                                key={src}
                                style={styles.tag}
                                onPress={() => setIncomeSources(incomeSources.filter((i) => i !== src))}
                            >
                                <Text style={styles.tagText}>{src}  ✕</Text>
                            </Pressable>
                        ))}
                    </View>

                    <View style={styles.navSplit}>
                        <RetroButton label="<- VOLTAR" onPress={() => setStep(1)} bg={COLORS.surface} />
                        <RetroButton label="PRÓXIMO ->" onPress={() => setStep(3)} bg={COLORS.accentLime} />
                    </View>
                </RetroCard>
            )}

            {step === 3 && (
                <RetroCard
                    headerLabel="Passo 3 de 4 • Saídas"
                    headerBg={COLORS.accentPink}
                    title="Categorias de Despesa"
                    activeShadow
                >
                    <Text style={styles.helper}>
                        Marque &quot;Aba dedicada&quot; nas categorias que você quer acompanhar em destaque.
                    </Text>
                    <RetroInput
                        label="NOME DA CATEGORIA"
                        placeholder="ex: Transporte, Lazer, Pets"
                        value={catInput}
                        onChangeText={setCatInput}
                    />

                    <View style={styles.switchRow}>
                        <Text style={styles.switchLabel}>Criar aba dedicada para esta categoria?</Text>
                        <Switch
                            value={catDedicated}
                            onValueChange={setCatDedicated}
                            trackColor={{ false: '#CCC', true: COLORS.accentPink }}
                        />
                    </View>

                    <RetroButton
                        label="+ ADICIONAR CATEGORIA"
                        onPress={addCategory}
                        bg={COLORS.accentPinkSoft}
                    />

                    <View style={styles.listCol}>
                        {categories.map((cat) => (
                            <View key={cat.name} style={styles.catRow}>
                                <View>
                                    <Text style={styles.tagText}>{cat.name}</Text>
                                    {cat.hasDedicatedControl && (
                                        <Text style={styles.badgeText}>★ ABA DEDICADA</Text>
                                    )}
                                </View>
                                <Pressable
                                    onPress={() =>
                                        setCategories(categories.filter((c) => c.name !== cat.name))
                                    }
                                >
                                    <Text style={styles.removeBtn}>Remover</Text>
                                </Pressable>
                            </View>
                        ))}
                    </View>

                    <View style={styles.navSplit}>
                        <RetroButton label="<- VOLTAR" onPress={() => setStep(2)} bg={COLORS.surface} />
                        <RetroButton label="PRÓXIMO ->" onPress={() => setStep(4)} bg={COLORS.accentLime} />
                    </View>
                </RetroCard>
            )}

            {step === 4 && (
                <RetroCard
                    headerLabel="Passo 4 de 4 • Patrimônio"
                    headerBg={COLORS.accentPink}
                    title="Controle de Investimentos"
                    activeShadow
                >
                    <View style={styles.switchRow}>
                        <Text style={styles.switchLabel}>Ativar aba de Investimentos?</Text>
                        <Switch
                            value={hasInvestments}
                            onValueChange={setHasInvestments}
                            trackColor={{ false: '#CCC', true: COLORS.accentPink }}
                        />
                    </View>

                    {hasInvestments && (
                        <>
                            <Text style={styles.helper}>
                                Ao ativar, criaremos automaticamente a categoria &quot;Investir&quot; nas suas despesas para lançar aportes direto de lá.
                            </Text>
                            <RetroInput
                                label="NOME DO ATIVO"
                                placeholder="ex: Tesouro Selic, Caixinha Nubank, MXRF11"
                                value={invInput}
                                onChangeText={setInvInput}
                            />
                            <RetroButton
                                label="+ ADICIONAR ATIVO"
                                onPress={() =>
                                    addItem(invInput, investments, setInvestments, () => setInvInput(''))
                                }
                                bg={COLORS.accentPinkSoft}
                            />

                            <View style={styles.tagsWrap}>
                                {investments.map((inv) => (
                                    <Pressable
                                        key={inv}
                                        style={styles.tag}
                                        onPress={() => setInvestments(investments.filter((i) => i !== inv))}
                                    >
                                        <Text style={styles.tagText}>{inv}  ✕</Text>
                                    </Pressable>
                                ))}
                            </View>
                        </>
                    )}

                    <View style={styles.navSplit}>
                        <RetroButton label="<- VOLTAR" onPress={() => setStep(3)} bg={COLORS.surface} />
                        <RetroButton
                            label={saving ? 'SALVANDO...' : 'CONCLUIR CADERNETTA ✓'}
                            onPress={handleFinishOnboarding}
                            bg={COLORS.accentLime}
                        />
                    </View>
                </RetroCard>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    content: { padding: 20, paddingTop: 32, paddingBottom: 48 },
    progressRow: {
        flexDirection: 'row',
        gap: 10,
        marginBottom: 18,
    },
    progressDot: {
        width: 32,
        height: 32,
        borderWidth: BORDERS.width,
        borderColor: COLORS.ink,
        borderRadius: BORDERS.radius,
        backgroundColor: COLORS.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    progressText: {
        fontFamily: FONTS.monoBold,
        fontSize: 13,
        color: COLORS.ink,
    },
    helper: {
        fontFamily: FONTS.body,
        fontSize: 13,
        color: COLORS.inkMuted,
        marginBottom: 12,
    },
    tagsWrap: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 14,
    },
    tag: {
        backgroundColor: COLORS.surface,
        borderWidth: BORDERS.width,
        borderColor: COLORS.ink,
        borderRadius: BORDERS.radius,
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    tagText: {
        fontFamily: FONTS.monoBold,
        fontSize: 12,
        color: COLORS.ink,
    },
    switchRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
        gap: 8,
    },
    switchLabel: {
        flex: 1,
        fontFamily: FONTS.bodySemiBold,
        fontSize: 13,
        color: COLORS.ink,
    },
    listCol: {
        marginTop: 14,
        gap: 8,
    },
    catRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: COLORS.surface,
        borderWidth: BORDERS.width,
        borderColor: COLORS.ink,
        borderRadius: BORDERS.radius,
        padding: 10,
    },
    badgeText: {
        fontFamily: FONTS.monoBold,
        fontSize: 10,
        color: COLORS.accentPink,
        marginTop: 2,
    },
    removeBtn: {
        fontFamily: FONTS.monoBold,
        fontSize: 11,
        color: COLORS.accentRed,
    },
    navRow: {
        marginTop: 20,
    },
    navSplit: {
        marginTop: 20,
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 10,
    },
});