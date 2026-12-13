import { Account, AccountRole, AccountYieldType, Transaction } from '@/types/database';
import { getZonedParts } from './date-utils';

/**
 * Taxa mensal líquida estimada para 100% do CDI (~0.85% a.m. líquido já descontando IR médio).
 */
export const DEFAULT_CDI_NET_MONTHLY_PERCENT = 0.85;

export const YIELD_TAG = '[Rendimento]';

const AUTO_CDI_ACCOUNT_KEYWORDS = [
  'nubank',
  'nuconta',
  'caixinha',
  'mercado pago',
  'picpay',
  'cdb',
  'iti',
  'pagbank',
];

export interface ResolvedYieldConfig {
  yieldType: AccountYieldType;
  yieldRate: number;
  effectiveMonthlyPercent: number;
  label: string | null;
}

/**
 * Resolve a configuração de rendimento da conta (incluindo fallback automático para contas
 * como Nubank / Investimento caso a migração SQL ainda não tenha sido aplicada).
 */
export function resolveAccountYieldConfig(
  account: Pick<Account, 'name' | 'type' | 'yield_type' | 'yield_rate'>
): ResolvedYieldConfig {
  let yieldType: AccountYieldType = account.yield_type || 'none';
  let yieldRate = Number(account.yield_rate) || 0;

  // Fallback inteligente se a coluna ainda não existir ou estiver zerada em contas remuneradas conhecidas
  if (account.yield_type === undefined || (yieldType === 'none' && yieldRate === 0)) {
    const lowerName = (account.name || '').trim().toLowerCase();
    if (
      account.type === 'investment' ||
      AUTO_CDI_ACCOUNT_KEYWORDS.some((kw) => lowerName.includes(kw))
    ) {
      if (account.yield_type === undefined) {
        yieldType = 'cdi_percent';
        yieldRate = 100;
      }
    } else if (account.type === 'savings' && account.yield_type === undefined) {
      yieldType = 'monthly_percent';
      yieldRate = 0.6;
    }
  }

  if (yieldType === 'cdi_percent' && yieldRate > 0) {
    const effectiveMonthlyPercent =
      Math.round((yieldRate / 100) * DEFAULT_CDI_NET_MONTHLY_PERCENT * 1000) / 1000;
    return {
      yieldType,
      yieldRate,
      effectiveMonthlyPercent,
      label: `${yieldRate}% do CDI`,
    };
  }

  if (yieldType === 'monthly_percent' && yieldRate > 0) {
    return {
      yieldType,
      yieldRate,
      effectiveMonthlyPercent: yieldRate,
      label: `${String(yieldRate).replace('.', ',')}% a.m.`,
    };
  }

  return {
    yieldType: 'none',
    yieldRate: 0,
    effectiveMonthlyPercent: 0,
    label: null,
  };
}

/**
 * Calcula a projeção de rendimento para 30 dias e 12 meses (juros compostos) sobre o saldo atual.
 */
export function calculateProjectedYield(
  currentBalance: number,
  effectiveMonthlyPercent: number
): { monthlyEstimate: number; yearlyEstimate: number } {
  if (currentBalance <= 0 || effectiveMonthlyPercent <= 0) {
    return { monthlyEstimate: 0, yearlyEstimate: 0 };
  }

  const monthlyRate = effectiveMonthlyPercent / 100;
  const monthlyEstimate = Math.round(currentBalance * monthlyRate * 100) / 100;
  const yearlyEstimate =
    Math.round(currentBalance * (Math.pow(1 + monthlyRate, 12) - 1) * 100) / 100;

  return { monthlyEstimate, yearlyEstimate };
}

/**
 * Identifica se uma transação é um lançamento de rendimento/juros de conta.
 */
export function isYieldTransaction(
  tx: Pick<Transaction, 'type' | 'description' | 'notes'>
): boolean {
  if (tx.type !== 'income') return false;
  if (tx.notes && tx.notes.includes(YIELD_TAG)) return true;
  const desc = (tx.description || '').trim().toLowerCase();
  return (
    desc.startsWith('rendimento:') ||
    desc.startsWith('rendimento ') ||
    desc.startsWith('juros:')
  );
}

/**
 * Calcula os rendimentos projetados pendentes das contas para o mês/ano selecionado.
 *
 * Regras:
 * - Se o mês for passado: retorna 0 (no passado só contam lançamentos efetivamente realizados).
 * - Se o mês for o atual: calcula pro-rata pelos dias restantes do mês (se for o último dia, retorna 0)
 *   e desconta o que já foi creditado/lançado.
 * - Se o mês for futuro: calcula a soma integral de estimated_monthly_yield de todas as contas.
 */
export function calculatePendingProjectedYield(
  accounts: Array<{
    estimated_monthly_yield?: number;
    total_yield_current_month?: number;
    is_emergency_reserve?: boolean | null;
    account_role?: AccountRole | null;
  }>,
  targetMonth: number,
  targetYear: number,
  currentMonth: number,
  currentYear: number,
  currentDay?: number
): number {
  if (!accounts || accounts.length === 0) return 0;

  // Contas de Caixinha e Reserva de Emergência ficam isoladas do fluxo e projeções mensais
  const operationalAccounts = accounts.filter(
    (a) => !a.is_emergency_reserve && (!a.account_role || a.account_role === 'operational')
  );
  if (operationalAccounts.length === 0) return 0;

  // Mês no passado: nenhum rendimento futuro pendente
  if (
    targetYear < currentYear ||
    (targetYear === currentYear && targetMonth < currentMonth)
  ) {
    return 0;
  }

  // Mês atual: pro-rata pelos dias restantes do mês e desconta o que já foi creditado
  if (targetYear === currentYear && targetMonth === currentMonth) {
    const todayDay = currentDay !== undefined ? currentDay : getZonedParts().day;
    const totalDaysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const remainingDays = Math.max(0, totalDaysInMonth - todayDay);

    if (remainingDays === 0) {
      return 0;
    }

    const remainingRatio = remainingDays / totalDaysInMonth;

    const pendingTotal = operationalAccounts.reduce((acc, a) => {
      const est = Number(a.estimated_monthly_yield) || 0;
      const recorded = Number(a.total_yield_current_month) || 0;
      const unrecordedEst = Math.max(0, est - recorded);
      const proRataEst = est * remainingRatio;
      return acc + Math.min(unrecordedEst, proRataEst);
    }, 0);

    return Math.round(pendingTotal * 100) / 100;
  }

  // Mês futuro: estimativa mensal integral
  const futureTotal = operationalAccounts.reduce((acc, a) => {
    return acc + (Number(a.estimated_monthly_yield) || 0);
  }, 0);
  return Math.round(futureTotal * 100) / 100;
}


