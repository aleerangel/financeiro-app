import { describe, it, expect } from 'vitest';
import {
  calculateSpendingLimitInsight,
  generateCategoryBreakdownInsight,
  generateTimeSeriesInsight,
} from './insight-utils';

const cleanSpace = (str: string) => str.replace(/\u00a0/g, ' ');

describe('insight-utils', () => {
  describe('calculateSpendingLimitInsight', () => {
    it('deve limitar pelo saldo em contas quando ele for o gargalo', () => {
      // Saldo em contas: 3000, pendências: 1000 => Saldo livre = 2000
      // Receitas: 10000, Despesas totais: 4000 => Fluxo livre = 6000
      // Gargalo = Saldo em contas (2000)
      const insight = calculateSpendingLimitInsight({
        totalAccountsBalance: 3000,
        pendingExpenses: 500,
        openInvoices: 500,
        receivedIncome: 5000,
        pendingIncome: 5000,
        paidExpense: 3000,
      });

      expect(insight.availableAmount).toBe(2000);
      expect(insight.limitingFactor).toBe('account_balance');
      expect(insight.isDeficit).toBe(false);
      expect(cleanSpace(insight.headline)).toContain('Disponível para gastar: R$ 2.000,00');
      expect(cleanSpace(insight.detail)).toContain('R$ 1.000,00 pendentes');
    });

    it('deve limitar pelo fluxo do mês quando ele for o gargalo', () => {
      // Saldo em contas: 20000, pendências: 1000 => Saldo livre = 19000
      // Receitas: 5000, Despesas totais: 4500 => Fluxo livre = 500
      // Gargalo = Fluxo do mês (500)
      const insight = calculateSpendingLimitInsight({
        totalAccountsBalance: 20000,
        pendingExpenses: 500,
        openInvoices: 500,
        receivedIncome: 3000,
        pendingIncome: 2000,
        paidExpense: 3500,
      });

      expect(insight.availableAmount).toBe(500);
      expect(insight.limitingFactor).toBe('monthly_flow');
      expect(insight.isDeficit).toBe(false);
      expect(cleanSpace(insight.headline)).toContain('Disponível para gastar: R$ 500,00');
      expect(insight.detail).toContain('fluxo de receitas do mês');
    });

    it('deve identificar déficit e alertar corretamente', () => {
      // Despesas superam receitas e saldo livre é negativo
      const insight = calculateSpendingLimitInsight({
        totalAccountsBalance: 1000,
        pendingExpenses: 1500,
        openInvoices: 0,
        receivedIncome: 2000,
        pendingIncome: 0,
        paidExpense: 2200,
      });

      expect(insight.isDeficit).toBe(true);
      expect(insight.limitingFactor).toBe('deficit');
      expect(cleanSpace(insight.headline)).toContain('Sem margem para gastos (déficit de R$ 1.700,00)');
    });

    it('deve reservar financiamento do início do próximo mês quando não houver receita prevista antes', () => {
      // Cenário real do usuário:
      // R$ 1.800 em conta, R$ 750 de fatura este mês, R$ 0 de receita prevista este mês,
      // e R$ 1.000 de financiamento dia 05 do próximo mês => só pode gastar R$ 50!
      const insight = calculateSpendingLimitInsight({
        totalAccountsBalance: 1800,
        pendingExpenses: 750,
        openInvoices: 0,
        receivedIncome: 0,
        pendingIncome: 0,
        paidExpense: 0,
        referenceMonth: 11, // Dezembro
        referenceYear: 2026,
        todayYMD: '2026-12-07',
        currentMonthTransactions: [
          { type: 'expense', amount: 750, is_paid: false, due_date: '2026-12-21' },
        ],
        nextMonthTransactions: [
          { type: 'expense', amount: 1000, is_paid: false, due_date: '2027-01-05' },
        ],
      });

      expect(insight.availableAmount).toBe(50);
      expect(insight.reservedNextMonthExpenses).toBe(1000);
      expect(insight.limitingFactor).toBe('next_month_reserve');
      expect(cleanSpace(insight.detail)).toContain('R$ 1.000,00 do próx. mês');
    });

    it('não deve bitributar saídas pendentes já separadas em caixinha', () => {
      // R$ 800 livres na conta corrente + R$ 1.000 separados na Caixinha das Contas
      // Financiamento de R$ 1.000 no dia 05 vinculado à caixinha => coberto 100% pela caixinha!
      // Logo, "Quanto posso gastar?" deve continuar R$ 800,00!
      const insight = calculateSpendingLimitInsight({
        totalAccountsBalance: 800,
        pendingExpenses: 0,
        openInvoices: 0,
        receivedIncome: 0,
        pendingIncome: 0,
        paidExpense: 0,
        referenceMonth: 11,
        referenceYear: 2026,
        todayYMD: '2026-12-07',
        pocketAccounts: [
          { id: 'pocket-1', current_balance: 1000, account_role: 'pocket_bills' },
        ],
        currentMonthTransactions: [],
        nextMonthTransactions: [
          {
            type: 'expense',
            amount: 1000,
            is_paid: false,
            due_date: '2027-01-05',
            reserved_account_id: 'pocket-1',
          },
        ],
      });

      expect(insight.availableAmount).toBe(800);
      expect(insight.totalCoveredByPockets).toBe(1000);
      expect(insight.reservedNextMonthExpenses).toBe(0);
    });

    it('deve descontar do saldo livre apenas a diferença se a caixinha não cobrir 100%', () => {
      // R$ 800 livres na conta corrente + R$ 700 na Caixinha das Contas
      // Financiamento de R$ 1.000 => faltam R$ 300 => livres = R$ 500!
      const insight = calculateSpendingLimitInsight({
        totalAccountsBalance: 800,
        pendingExpenses: 0,
        openInvoices: 0,
        receivedIncome: 0,
        pendingIncome: 0,
        paidExpense: 0,
        referenceMonth: 11,
        referenceYear: 2026,
        todayYMD: '2026-12-07',
        pocketAccounts: [
          { id: 'pocket-1', current_balance: 700, account_role: 'pocket_bills' },
        ],
        currentMonthTransactions: [],
        nextMonthTransactions: [
          {
            type: 'expense',
            amount: 1000,
            is_paid: false,
            due_date: '2027-01-05',
            reserved_account_id: 'pocket-1',
          },
        ],
      });

      expect(insight.availableAmount).toBe(500);
      expect(insight.totalCoveredByPockets).toBe(700);
      expect(insight.reservedNextMonthExpenses).toBe(300);
    });
  });

  describe('generateCategoryBreakdownInsight', () => {
    it('deve extrair a categoria líder de despesas com percentual correto', () => {
      const insight = generateCategoryBreakdownInsight(
        [
          { name: 'Alimentação', amount: 1500 },
          { name: 'Transporte', amount: 500 },
          { name: 'Lazer', amount: 500 },
        ],
        'expense'
      );

      expect(insight.leadCategoryName).toBe('Alimentação');
      expect(insight.leadPercentage).toBe(60);
      expect(insight.headline).toContain('Alimentação lidera com 60% dos gastos');
    });

    it('deve tratar lista vazia com mensagem amigável', () => {
      const insight = generateCategoryBreakdownInsight([], 'income');
      expect(insight.headline).toBe('Nenhuma receita registrada no período');
    });
  });

  describe('generateTimeSeriesInsight', () => {
    it('deve calcular crescimento e formatar início e fim', () => {
      const insight = generateTimeSeriesInsight('Receita', [
        { label: 'Jun', value: 85000 },
        { label: 'Jul', value: 90000 },
        { label: 'Nov', value: 108000 },
      ]);

      expect(insight.trend).toBe('up');
      expect(insight.growthPct).toBe(27);
      expect(insight.headline).toBe('Receita subiu 27% de Jun a Nov');
      expect(cleanSpace(insight.startEndNote)).toContain('Jun: R$ 85.000,00 → Nov: R$ 108.000,00');
    });

    it('deve calcular queda corretamente', () => {
      const insight = generateTimeSeriesInsight('Gastos', [
        { label: 'Out', value: 10000 },
        { label: 'Nov', value: 8000 },
      ]);

      expect(insight.trend).toBe('down');
      expect(insight.growthPct).toBe(-20);
      expect(insight.headline).toBe('Gastos recuou 20% de Out a Nov');
    });
  });
});
