'use server';

import { createClient, getAuthenticatedUser } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { Recurrence, RecurrenceAllocationRule, TransactionType, FinancialScope } from '@/types/database';
import { isPastMonth, getZonedParts, getTodayYMD } from '@/lib/date-utils';
import { isRecurrenceEligible, buildDueDate } from '@/lib/recurrence-utils';
import { isBusinessRecurrence, applyScopeToNotes } from '@/lib/business-scope-utils';

export interface CreateRecurrenceInput {
  description: string;
  amount: number;
  type: TransactionType;
  category_id?: string | null;
  account_id?: string | null;
  credit_card_id?: string | null;
  due_day: number;
  frequency?: 'monthly' | 'yearly';
  scope?: FinancialScope;
  allocation_rules?: RecurrenceAllocationRule[];
}

export interface UpdateRecurrenceInput {
  description?: string;
  amount?: number;
  type?: TransactionType;
  category_id?: string | null;
  account_id?: string | null;
  credit_card_id?: string | null;
  due_day?: number;
  frequency?: 'monthly' | 'yearly';
  active?: boolean;
  scope?: FinancialScope;
  allocation_rules?: RecurrenceAllocationRule[];
}

export async function getRecurrences(): Promise<Recurrence[]> {
  const supabase = await createClient();
  const user = await getAuthenticatedUser();

  if (!user) throw new Error('Não autenticado');

  const { data, error } = await supabase
    .from('recurrences')
    .select(`
      *,
      category:categories(*),
      account:accounts(*),
      credit_card:credit_cards(*)
    `)
    .eq('user_id', user.id)
    .order('due_day', { ascending: true });

  if (error) {
    console.error('Erro ao buscar recorrências:', error);
    return [];
  }

  return (data as unknown as Recurrence[]) || [];
}

/**
 * Garante que as despesas e receitas fixas ativas sejam geradas como transações
 * pendentes no mês/ano informado. Idempotente: o índice único
 * (recurrence_id, due_date) no banco impede duplicatas mesmo com chamadas concorrentes.
 *
 * Regras:
 * - nunca gera em meses passados (fuso America/Sao_Paulo);
 * - só gera a partir do mês de criação da recorrência;
 * - NÃO chama revalidatePath: é executada durante o render do servidor.
 */
// Cache de sincronização de recorrências em memória por usuário e mês (TTL de 5 minutos)
// Evita consultas e mutações repetidas no banco a cada requisição ou navegação no dashboard
const syncCache = new Map<string, number>();
const SYNC_CACHE_TTL_MS = 5 * 60 * 1000;

function invalidateRecurrenceSync(userId?: string) {
  if (!userId) {
    syncCache.clear();
    return;
  }
  for (const key of syncCache.keys()) {
    if (key.startsWith(userId)) {
      syncCache.delete(key);
    }
  }
}

/**
 * Sincroniza lançamentos automáticos de contas fixas para o mês/ano fornecido.
 *
 * Regras:
 * - nunca gera em meses passados (fuso America/Sao_Paulo);
 * - só gera a partir do mês de criação da recorrência;
 * - utiliza cache em memória para evitar rodar queries repetidas na mesma sessão;
 * - NÃO chama revalidatePath: é executada durante o render do servidor.
 */
export async function syncMonthlyRecurrences(month: number, year: number) {
  if (isPastMonth(month, year)) return;

  const supabase = await createClient();
  const user = await getAuthenticatedUser();

  if (!user) throw new Error('Não autenticado');

  const cacheKey = `${user.id}-${year}-${month}`;
  const lastSync = syncCache.get(cacheKey);
  if (lastSync && Date.now() - lastSync < SYNC_CACHE_TTL_MS) {
    return;
  }

  let { data: recurrences, error: recError } = await supabase
    .from('recurrences')
    .select(`
      id, user_id, description, amount, type, due_day, frequency, active, created_at,
      category_id, account_id, credit_card_id, scope,
      category:categories(id, name, color, icon, scope)
    `)
    .eq('user_id', user.id)
    .eq('active', true);

  if (recError && recError.message?.includes('scope')) {
    const retry = await supabase
      .from('recurrences')
      .select(`
        id, user_id, description, amount, type, due_day, frequency, active, created_at,
        category_id, account_id, credit_card_id,
        category:categories(id, name, color, icon)
      `)
      .eq('user_id', user.id)
      .eq('active', true);
    recurrences = retry.data as typeof recurrences;
    recError = retry.error;
  }

  if (recError) {
    console.error('Erro ao buscar recorrências para sincronização:', recError);
    return;
  }

  if (!recurrences || recurrences.length === 0) {
    syncCache.set(cacheKey, Date.now());
    return;
  }

  const eligible = recurrences.filter((rec) => isRecurrenceEligible(rec, month, year));
  if (eligible.length === 0) {
    syncCache.set(cacheKey, Date.now());
    return;
  }

  const startDate = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const endDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const { data: existing } = await supabase
    .from('transactions')
    .select('recurrence_id')
    .eq('user_id', user.id)
    .not('recurrence_id', 'is', null)
    .gte('due_date', startDate)
    .lte('due_date', endDate);

  const existingIds = new Set((existing || []).map((t) => t.recurrence_id));
  const toInsert = eligible.filter((rec) => !existingIds.has(rec.id));

  if (toInsert.length > 0) {
    const rows = toInsert.map((rec) => {
      const dueDate = buildDueDate(year, month, rec.due_day);
      const isBiz = isBusinessRecurrence(rec as unknown as Recurrence);
      const scope: FinancialScope = isBiz ? 'business' : 'personal';
      return {
        user_id: user.id,
        description: rec.description,
        amount: rec.amount,
        type: rec.type,
        payment_method: rec.credit_card_id ? 'credit' : rec.account_id ? 'debit' : 'pix',
        transaction_date: dueDate,
        due_date: dueDate,
        category_id: rec.category_id || null,
        account_id: rec.account_id || null,
        credit_card_id: rec.credit_card_id || null,
        recurrence_id: rec.id,
        is_paid: false,
        paid_at: null,
        notes: applyScopeToNotes('Lançamento automático de conta fixa', scope),
        scope,
      };
    });

    // ignoreDuplicates => ON CONFLICT DO NOTHING (corrida entre abas/dispositivos)
    let { error: insertError } = await supabase
      .from('transactions')
      .upsert(rows, { onConflict: 'recurrence_id,due_date', ignoreDuplicates: true });

    if (insertError && insertError.message?.includes('scope')) {
      const fallbackRows = rows.map(({ scope: _s, ...rest }) => {
        void _s;
        return rest;
      });
      const retry = await supabase
        .from('transactions')
        .upsert(fallbackRows, { onConflict: 'recurrence_id,due_date', ignoreDuplicates: true });
      insertError = retry.error;
    }

    if (insertError) {
      console.error('Erro ao sincronizar transações recorrentes:', insertError);
    }
  }

  // Propaga categoria/descrição editadas na recorrência para os lançamentos do mês em paralelo
  await Promise.all(
    eligible.map((rec) =>
      supabase
        .from('transactions')
        .update({
          category_id: rec.category_id || null,
          description: rec.description,
        })
        .eq('user_id', user.id)
        .eq('recurrence_id', rec.id)
        .gte('due_date', startDate)
        .lte('due_date', endDate)
    )
  );

  syncCache.set(cacheKey, Date.now());
}

export async function createRecurrence(input: CreateRecurrenceInput) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const baseRecRow = {
    user_id: user.id,
    description: input.description.trim(),
    amount: input.amount,
    type: input.type,
    category_id: input.category_id || null,
    account_id: input.account_id || null,
    credit_card_id: input.credit_card_id || null,
    due_day: input.due_day,
    frequency: input.frequency || 'monthly',
    active: true,
  };

  let { data, error } = await supabase
    .from('recurrences')
    .insert({
      ...baseRecRow,
      ...(input.scope ? { scope: input.scope } : {}),
      ...(input.allocation_rules && input.allocation_rules.length > 0
        ? { allocation_rules: input.allocation_rules }
        : {}),
    })
    .select()
    .single();

  if (
    error &&
    ((input.scope && error.message?.includes('scope')) ||
      error.message?.includes('allocation_rules'))
  ) {
    const retry = await supabase
      .from('recurrences')
      .insert(baseRecRow)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) throw new Error(error.message);

  invalidateRecurrenceSync(user.id);

  // Sincroniza imediatamente com o mês atual
  const today = getZonedParts();
  await syncMonthlyRecurrences(today.month, today.year);

  revalidatePath('/recorrencias');
  revalidatePath('/dashboard');
  return data;
}

export async function updateRecurrence(id: string, input: UpdateRecurrenceInput): Promise<Recurrence> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const updates: Record<string, unknown> = {};
  if (input.description !== undefined) updates.description = input.description.trim();
  if (input.amount !== undefined) updates.amount = input.amount;
  if (input.type !== undefined) updates.type = input.type;
  if (input.category_id !== undefined) updates.category_id = input.category_id;
  if (input.account_id !== undefined) updates.account_id = input.account_id;
  if (input.credit_card_id !== undefined) updates.credit_card_id = input.credit_card_id;
  if (input.due_day !== undefined) updates.due_day = input.due_day;
  if (input.frequency !== undefined) updates.frequency = input.frequency;
  if (input.active !== undefined) updates.active = input.active;
  if (input.scope !== undefined) updates.scope = input.scope;
  if (input.allocation_rules !== undefined) updates.allocation_rules = input.allocation_rules;

  let { data, error } = await supabase
    .from('recurrences')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
    .select(`
      *,
      category:categories(*),
      account:accounts(*),
      credit_card:credit_cards(*)
    `)
    .single();

  if (
    error &&
    ((input.scope !== undefined && error.message?.includes('scope')) ||
      error.message?.includes('allocation_rules'))
  ) {
    if (error.message?.includes('scope')) delete updates.scope;
    if (error.message?.includes('allocation_rules')) delete updates.allocation_rules;
    const retry = await supabase
      .from('recurrences')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id)
      .select(`
        *,
        category:categories(*),
        account:accounts(*),
        credit_card:credit_cards(*)
      `)
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) throw new Error(error.message);

  // Sincroniza lançamentos pendentes (não pagos) gerados por esta recorrência
  const txUpdates: Record<string, unknown> = {};
  if (input.description !== undefined) txUpdates.description = input.description.trim();
  if (input.amount !== undefined) txUpdates.amount = input.amount;
  if (input.type !== undefined) txUpdates.type = input.type;
  if (input.category_id !== undefined) txUpdates.category_id = input.category_id;
  if (input.account_id !== undefined) txUpdates.account_id = input.account_id;
  if (input.credit_card_id !== undefined) txUpdates.credit_card_id = input.credit_card_id;
  if (input.scope !== undefined) txUpdates.scope = input.scope;

  if (input.credit_card_id) {
    txUpdates.payment_method = 'credit';
  } else if (input.account_id) {
    txUpdates.payment_method = 'debit';
  }

  if (Object.keys(txUpdates).length > 0) {
    await supabase
      .from('transactions')
      .update(txUpdates)
      .eq('recurrence_id', id)
      .eq('user_id', user.id)
      .eq('is_paid', false);
  }

  invalidateRecurrenceSync(user.id);

  revalidatePath('/recorrencias');
  revalidatePath('/transacoes');
  revalidatePath('/dashboard');

  return data as unknown as Recurrence;
}

export async function toggleRecurrenceActive(id: string, active: boolean) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const { error } = await supabase
    .from('recurrences')
    .update({ active })
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw new Error(error.message);

  invalidateRecurrenceSync(user.id);

  revalidatePath('/recorrencias');
  revalidatePath('/dashboard');
}

export async function deleteRecurrence(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const { error } = await supabase
    .from('recurrences')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw new Error(error.message);

  invalidateRecurrenceSync(user.id);

  revalidatePath('/recorrencias');
  revalidatePath('/dashboard');
}

export interface AdvanceRecurrencePaymentInput {
  recurrenceId: string;
  targetMonth: number; // 0 a 11
  targetYear: number;
  amount?: number;
  accountId?: string | null;
  paidDate?: string; // YYYY-MM-DD
}

export async function advanceRecurrencePayment(input: AdvanceRecurrencePaymentInput) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  // 1. Busca a conta fixa
  const { data: rec, error: recError } = await supabase
    .from('recurrences')
    .select('*')
    .eq('id', input.recurrenceId)
    .eq('user_id', user.id)
    .single();

  if (recError || !rec) {
    throw new Error('Conta fixa não encontrada.');
  }

  // 2. Garante sincronização da competência alvo
  await syncMonthlyRecurrences(input.targetMonth, input.targetYear);

  const startDate = `${input.targetYear}-${String(input.targetMonth + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(input.targetYear, input.targetMonth + 1, 0).getDate();
  const endDate = `${input.targetYear}-${String(input.targetMonth + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  // 3. Busca o lançamento já existente da competência
  const { data: existingTx } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', user.id)
    .eq('recurrence_id', rec.id)
    .gte('due_date', startDate)
    .lte('due_date', endDate)
    .maybeSingle();

  const paidDateStr = input.paidDate || getTodayYMD();
  const resolvedPaidAt = `${paidDateStr}T12:00:00.000Z`;
  const effectiveAmount = input.amount !== undefined && input.amount > 0 ? input.amount : Number(rec.amount);

  let targetTxId: string;

  if (existingTx) {
    targetTxId = existingTx.id;
    const { error: updateError } = await supabase
      .from('transactions')
      .update({
        is_paid: true,
        paid_at: resolvedPaidAt,
        amount: effectiveAmount,
        account_id: input.accountId !== undefined ? input.accountId : existingTx.account_id,
        notes: existingTx.notes
          ? `${existingTx.notes}\n[PAGAMENTO_ADIANTADO]`
          : '[PAGAMENTO_ADIANTADO]',
      })
      .eq('id', existingTx.id)
      .eq('user_id', user.id);

    if (updateError) throw new Error(updateError.message);
  } else {
    // Se não existia ainda, cria o lançamento da competência já como pago
    const dueDate = buildDueDate(input.targetYear, input.targetMonth, rec.due_day);
    const isBiz = isBusinessRecurrence(rec as unknown as Recurrence);
    const scope: FinancialScope = isBiz ? 'business' : 'personal';

    const { data: newTx, error: insertError } = await supabase
      .from('transactions')
      .insert({
        user_id: user.id,
        description: rec.description,
        amount: effectiveAmount,
        type: rec.type,
        payment_method: rec.credit_card_id ? 'credit' : rec.account_id ? 'debit' : 'pix',
        transaction_date: dueDate,
        due_date: dueDate,
        category_id: rec.category_id || null,
        account_id: input.accountId !== undefined ? input.accountId : rec.account_id || null,
        credit_card_id: rec.credit_card_id || null,
        recurrence_id: rec.id,
        is_paid: true,
        paid_at: resolvedPaidAt,
        notes: applyScopeToNotes('Lançamento adiantado de conta fixa [PAGAMENTO_ADIANTADO]', scope),
        scope,
      })
      .select()
      .single();

    if (insertError) throw new Error(insertError.message);
    targetTxId = newTx.id;
  }

  invalidateRecurrenceSync(user.id);

  revalidatePath('/recorrencias');
  revalidatePath('/transacoes');
  revalidatePath('/dashboard');
  revalidatePath('/contas');

  return { success: true, transactionId: targetTxId };
}

export async function getRecurrenceAllocationRules(
  recurrenceId: string
): Promise<RecurrenceAllocationRule[]> {
  const supabase = await createClient();
  const user = await getAuthenticatedUser();
  if (!user || !recurrenceId) return [];

  const { data, error } = await supabase
    .from('recurrences')
    .select('allocation_rules')
    .eq('id', recurrenceId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !data || !Array.isArray(data.allocation_rules)) {
    return [];
  }

  return data.allocation_rules as RecurrenceAllocationRule[];
}

