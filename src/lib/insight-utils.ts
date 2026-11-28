import { formatCurrency } from './utils';

export interface SpendingLimitParams {
  totalAccountsBalance: number;
  pendingExpenses: number;
  openInvoices: number;
  receivedIncome: number;
  pendingIncome: number;
  paidExpense: number;
}

export interface SpendingLimitInsight {
  availableAmount: number;
  limitingFactor: 'account_balance' | 'monthly_flow' | 'balanced' | 'deficit';
  headline: string;
  detail: string;
  isDeficit: boolean;
  realAccountFree: number;
  monthlyFlowFree: number;
}

/**
 * Calcula a margem conservadora de gastos ("Quanto posso gastar?")
 * Escolhendo o menor valor entre Saldo Livre em Contas e Fluxo Projetado do Mês,
 * deixando claro qual fator é o gargalo.
 */
export function calculateSpendingLimitInsight({
  totalAccountsBalance,
  pendingExpenses,
  openInvoices,
  receivedIncome,
  pendingIncome,
  paidExpense,
}: SpendingLimitParams): SpendingLimitInsight {
  // 1. Saldo Real em Contas Livre: Dinheiro físico hoje menos compromissos futuros do mês
  const pendingObligations = Math.max(0, pendingExpenses) + Math.max(0, openInvoices);
  const realAccountFree = Number(totalAccountsBalance || 0) - pendingObligations;

  // 2. Fluxo Projetado do Mês Livre: Receitas totais menos despesas totais do mês
  const totalIncome = Math.max(0, receivedIncome) + Math.max(0, pendingIncome);
  const totalExpense = Math.max(0, paidExpense) + pendingObligations;
  const monthlyFlowFree = totalIncome - totalExpense;

  // 3. Critério Conservador: O menor dos dois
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
        limiting === 'account_balance'
          ? 'Contas pendentes superam o saldo atual em contas bancárias'
          : 'Despesas totais superam as receitas previstas para o mês',
      isDeficit: true,
      realAccountFree,
      monthlyFlowFree,
    };
  }

  if (availableAmount === 0) {
    return {
      availableAmount: 0,
      limitingFactor: 'balanced',
      headline: 'Orçamento 100% comprometido até o fechamento do mês',
      detail: 'Todas as receitas e saldos estão alocados para despesas e faturas previstas',
      isDeficit: false,
      realAccountFree,
      monthlyFlowFree,
    };
  }

  // Margem positiva
  const isLimitedByBalance = realAccountFree < monthlyFlowFree;
  const limitingFactor = isLimitedByBalance ? 'account_balance' : 'monthly_flow';

  return {
    availableAmount,
    limitingFactor,
    headline: `Disponível para gastar: ${formatCurrency(availableAmount)} até o fechamento do mês`,
    detail: isLimitedByBalance
      ? 'Limitado pelo saldo disponível em contas'
      : 'Limitado pelo fluxo de receitas do mês',
    isDeficit: false,
    realAccountFree,
    monthlyFlowFree,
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
