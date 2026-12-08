import { formatCurrency } from './utils';
import { getTodayYMD, getZonedParts } from './date-utils';

export interface SpendingTxLike {
  type: string;
  amount: number | string;
  is_paid: boolean;
  due_date?: string | null;
}

export interface SpendingLimitParams {
  totalAccountsBalance: number;
  pendingExpenses: number;
  openInvoices: number;
  receivedIncome: number;
  pendingIncome: number;
  paidExpense: number;
  currentMonthTransactions?: SpendingTxLike[];
  nextMonthTransactions?: SpendingTxLike[];
  referenceMonth?: number;
  referenceYear?: number;
  todayYMD?: string;
}

export interface SpendingLimitInsight {
  availableAmount: number;
  limitingFactor: 'account_balance' | 'monthly_flow' | 'next_month_reserve' | 'balanced' | 'deficit';
  headline: string;
  detail: string;
  isDeficit: boolean;
  realAccountFree: number;
  monthlyFlowFree: number;
  reservedNextMonthExpenses: number;
  horizonDate?: string;
}

function formatShortBrDate(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

/**
 * Calcula a margem conservadora de gastos ("Quanto posso gastar?")
 * considerando compromissos do mês atual e obrigações do início do próximo mês
 * até a próxima receita prevista (ou até o dia 10 do próximo mês caso não haja receita prevista).
 */
export function calculateSpendingLimitInsight({
  totalAccountsBalance,
  pendingExpenses,
  openInvoices,
  receivedIncome,
  pendingIncome,
  paidExpense,
  currentMonthTransactions,
  nextMonthTransactions,
  referenceMonth,
  referenceYear,
  todayYMD,
}: SpendingLimitParams): SpendingLimitInsight {
  const balance = Number(totalAccountsBalance || 0);
  const currPendingExp = Math.max(0, Number(pendingExpenses) || 0);
  const currOpenInv = Math.max(0, Number(openInvoices) || 0);
  const recInc = Math.max(0, Number(receivedIncome) || 0);
  const pendInc = Math.max(0, Number(pendingIncome) || 0);
  const pdExp = Math.max(0, Number(paidExpense) || 0);

  // Determina o horizonte de proteção (próxima receita prevista ou dia 10 do mês seguinte)
  const zonedNow = getZonedParts();
  const refM = referenceMonth ?? zonedNow.month;
  const refY = referenceYear ?? zonedNow.year;
  const todayStr = todayYMD || getTodayYMD();
  const nextM = (refM + 1) % 12;
  const nextY = refM === 11 ? refY + 1 : refY;
  const fallbackNextMonthHorizon = `${nextY}-${String(nextM + 1).padStart(2, '0')}-10`;

  let horizonDate: string | undefined;
  let reservedNextMonthExpenses = 0;
  let pendingCurrentUntilHorizon = currPendingExp;

  if (currentMonthTransactions || nextMonthTransactions) {
    const allUpcomingIncomes = [
      ...(currentMonthTransactions || []),
      ...(nextMonthTransactions || []),
    ]
      .filter(
        (t) =>
          t.type === 'income' &&
          !t.is_paid &&
          t.due_date &&
          t.due_date >= todayStr
      )
      .map((t) => t.due_date as string)
      .sort((a, b) => a.localeCompare(b));

    const nextIncomeDate = allUpcomingIncomes[0];
    horizonDate = nextIncomeDate || fallbackNextMonthHorizon;

    // Se a próxima receita é ainda neste mês, reserva contas pendentes vencidas até ela
    // (ou todas se houver déficit de caixa posterior no mesmo mês)
    if (currentMonthTransactions && nextIncomeDate && nextIncomeDate <= `${refY}-${String(refM + 1).padStart(2, '0')}-31`) {
      pendingCurrentUntilHorizon = currentMonthTransactions
        .filter(
          (t) =>
            t.type === 'expense' &&
            !t.is_paid &&
            (!t.due_date || t.due_date <= nextIncomeDate)
        )
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    }

    // Despesas e faturas do próximo mês até o horizonte (próxima receita ou dia 10)
    if (nextMonthTransactions) {
      reservedNextMonthExpenses = nextMonthTransactions
        .filter(
          (t) =>
            t.type === 'expense' &&
            !t.is_paid &&
            t.due_date &&
            t.due_date <= horizonDate!
        )
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    }
  }

  // 1. Caixa Real Livre até a próxima receita (descontando pendências atuais + reservas do próx. mês)
  const realAccountFreeUntilHorizon =
    balance - (pendingCurrentUntilHorizon + currOpenInv + reservedNextMonthExpenses);

  // 2. Caixa Projetado até o fechamento (inclui receitas pendentes do mês atual e todas despesas do mês + próx mês reservado)
  const endOfMonthCashFree =
    balance + pendInc - (currPendingExp + currOpenInv + reservedNextMonthExpenses);

  const realAccountFree = Math.min(realAccountFreeUntilHorizon, endOfMonthCashFree);

  // 3. Fluxo do Mês (quando há receita registrada/prevista no mês)
  const totalMonthIncome = recInc + pendInc;
  const totalMonthExpense = pdExp + currPendingExp + currOpenInv;
  const hasMonthIncome = totalMonthIncome > 0;
  const monthlyFlowFree = hasMonthIncome
    ? totalMonthIncome - totalMonthExpense
    : realAccountFree;

  // Critério Conservador: O menor valor entre Caixa Real Livre (com reserva próx. mês) e Fluxo do Mês
  const availableAmount = Math.min(realAccountFree, monthlyFlowFree);
  const isDeficit = availableAmount < 0;

  if (isDeficit) {
    const deficitAbs = Math.abs(availableAmount);
    const limiting = realAccountFree <= monthlyFlowFree ? 'account_balance' : 'monthly_flow';
    return {
      availableAmount,
      limitingFactor: 'deficit',
      headline: `Sem margem para gastos (déficit de ${formatCurrency(deficitAbs)})`,
      detail:
        reservedNextMonthExpenses > 0 && limiting === 'account_balance'
          ? `Saldo insuficiente considerando ${formatCurrency(reservedNextMonthExpenses)} do próx. mês (até ${formatShortBrDate(horizonDate || fallbackNextMonthHorizon)})`
          : limiting === 'account_balance'
          ? 'Contas pendentes superam o saldo atual em contas bancárias'
          : 'Despesas totais superam as receitas previstas para o mês',
      isDeficit: true,
      realAccountFree,
      monthlyFlowFree,
      reservedNextMonthExpenses,
      horizonDate,
    };
  }

  if (availableAmount === 0) {
    return {
      availableAmount: 0,
      limitingFactor: 'balanced',
      headline: 'Orçamento 100% comprometido até o fechamento do mês',
      detail:
        reservedNextMonthExpenses > 0
          ? `Saldo alocado para contas deste mês e ${formatCurrency(reservedNextMonthExpenses)} do próx. mês`
          : 'Todas as receitas e saldos estão alocados para despesas e faturas previstas',
      isDeficit: false,
      realAccountFree,
      monthlyFlowFree,
      reservedNextMonthExpenses,
      horizonDate,
    };
  }

  // Margem positiva
  const isLimitedByNextMonth =
    reservedNextMonthExpenses > 0 && realAccountFree <= monthlyFlowFree;
  const isLimitedByBalance = realAccountFree < monthlyFlowFree;
  const limitingFactor = isLimitedByNextMonth
    ? 'next_month_reserve'
    : isLimitedByBalance
    ? 'account_balance'
    : 'monthly_flow';

  let detail = 'Limitado pelo fluxo de receitas do mês';
  if (isLimitedByNextMonth && horizonDate) {
    detail = `Já reservando ${formatCurrency(reservedNextMonthExpenses)} do próx. mês (até ${formatShortBrDate(horizonDate)})`;
  } else if (isLimitedByBalance) {
    detail =
      currPendingExp + currOpenInv > 0
        ? `Saldo livre após descontar ${formatCurrency(currPendingExp + currOpenInv)} pendentes`
        : 'Limitado pelo saldo disponível em contas';
  }

  return {
    availableAmount,
    limitingFactor,
    headline: `Disponível para gastar: ${formatCurrency(availableAmount)}`,
    detail,
    isDeficit: false,
    realAccountFree,
    monthlyFlowFree,
    reservedNextMonthExpenses,
    horizonDate,
  };
}

export interface CategoryItemInsight {
  name: string;
  amount: number;
}

/**
 * Gera um título conclusivo para distribuição de categorias (Nota 01 / Sênior)
 * Ex: "Alimentação lidera com 42% dos gastos (R$ 1.850)"
 */
export function generateCategoryBreakdownInsight(
  categories: CategoryItemInsight[],
  type: 'expense' | 'income'
): {
  headline: string;
  leadCategoryName?: string;
  leadPercentage?: number;
} {
  const active = categories.filter((c) => c.amount > 0);
  if (active.length === 0) {
    return {
      headline: type === 'income' ? 'Nenhuma receita registrada no período' : 'Nenhuma despesa registrada no período',
    };
  }

  const sorted = [...active].sort((a, b) => b.amount - a.amount);
  const total = sorted.reduce((sum, c) => sum + c.amount, 0);
  const leader = sorted[0];

  if (!leader || total <= 0) {
    return {
      headline: type === 'income' ? 'Composição de Receitas' : 'Composição de Despesas',
    };
  }

  const percentage = Math.round((leader.amount / total) * 100);
  const formattedVal = formatCurrency(leader.amount);

  if (type === 'income') {
    return {
      headline: `${leader.name} lidera com ${percentage}% das receitas (${formattedVal})`,
      leadCategoryName: leader.name,
      leadPercentage: percentage,
    };
  }

  return {
    headline: `${leader.name} lidera com ${percentage}% dos gastos (${formattedVal})`,
    leadCategoryName: leader.name,
    leadPercentage: percentage,
  };
}

export interface TimeSeriesPoint {
  label: string;
  value: number;
}

/**
 * Gera um título conclusivo para séries temporais (Nota 01 / Sênior)
 * Ex: "Receita subiu 27% de Jun a Nov (Jun: R$ 85k → Nov: R$ 108k)"
 */
export function generateTimeSeriesInsight(
  metricName: string,
  points: TimeSeriesPoint[],
  formatVal: (v: number) => string = formatCurrency
): {
  headline: string;
  startEndNote: string;
  growthPct: number | null;
  trend: 'up' | 'down' | 'neutral';
} {
  if (points.length < 2) {
    const single = points[0];
    return {
      headline: single ? `${metricName}: ${formatVal(single.value)}` : metricName,
      startEndNote: '',
      growthPct: null,
      trend: 'neutral',
    };
  }

  const start = points[0];
  const end = points[points.length - 1];

  let growthPct = 0;
  if (start.value > 0) {
    growthPct = Math.round(((end.value - start.value) / start.value) * 100);
  } else if (start.value === 0 && end.value > 0) {
    growthPct = 100;
  } else if (start.value === 0 && end.value === 0) {
    growthPct = 0;
  } else {
    // Variações com valores negativos
    growthPct = Math.round(((end.value - start.value) / Math.abs(start.value || 1)) * 100);
  }

  const startEndNote = `${start.label}: ${formatVal(start.value)} → ${end.label}: ${formatVal(end.value)}`;

  if (growthPct > 0) {
    return {
      headline: `${metricName} subiu ${growthPct}% de ${start.label} a ${end.label}`,
      startEndNote,
      growthPct,
      trend: 'up',
    };
  } else if (growthPct < 0) {
    return {
      headline: `${metricName} recuou ${Math.abs(growthPct)}% de ${start.label} a ${end.label}`,
      startEndNote,
      growthPct,
      trend: 'down',
    };
  }

  return {
    headline: `${metricName} manteve-se estável de ${start.label} a ${end.label}`,
    startEndNote,
    growthPct: 0,
    trend: 'neutral',
  };
}
