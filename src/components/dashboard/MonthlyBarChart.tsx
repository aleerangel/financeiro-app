'use client';

import { useMemo } from 'react';
import { Transaction } from '@/types/database';
import { AccountWithBalance } from '@/lib/actions/accounts';
import { calculatePendingProjectedYield } from '@/lib/account-yield-utils';
import {
  CategoryMonthlyEvolutionItem,
  computeCategoryEvolutionMetrics,
} from '@/lib/category-evolution-utils';
import { resolveIncomeCategoryMeta } from '@/lib/business-scope-utils';
import { useReferenceMonthTransactions } from '@/hooks/useReferenceMonthTransactions';
import { isBalanceAdjustmentTransaction, isTransferTransaction } from '@/lib/account-reserve-utils';
import { generateCategoryBreakdownInsight } from '@/lib/insight-utils';
import { formatCurrency } from '@/lib/utils';
import { isPastMonth } from '@/lib/date-utils';
import {
  TrendingUp,
  Sparkles,
  Maximize2,
  ArrowUpRight,
  ArrowDownRight,
  ChevronLeft,
  ChevronRight,
  Filter,
  BarChart2,
} from 'lucide-react';

const MONTH_SHORT_NAMES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

interface MonthlyBarChartProps {
  transactions: Transaction[];
  accounts?: AccountWithBalance[];
  incomeEvolution?: CategoryMonthlyEvolutionItem[];
  currentMonth?: number;
  year?: number;
  onExpandEvolution?: (refMonth: number, refYear: number) => void;
  hideMonthSelector?: boolean;
  periodLabel?: string;
}

export function MonthlyBarChart({
  transactions,
  accounts = [],
  incomeEvolution = [],
  currentMonth = new Date().getMonth(),
  year = new Date().getFullYear(),
  onExpandEvolution,
  hideMonthSelector = false,
  periodLabel,
}: MonthlyBarChartProps) {
  const {
    refMonth,
    refYear,
    loadingCustom,
    activeTransactions,
    selectReferencePeriod,
    handlePrevMonth,
    handleNextMonth,
  } = useReferenceMonthTransactions(transactions, currentMonth, year);

  const isPast = isPastMonth(refMonth, refYear);

  const evolutionMetricsMap = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof computeCategoryEvolutionMetrics>
    >();
    for (const item of incomeEvolution) {
      map.set(
        item.name.toLowerCase(),
        computeCategoryEvolutionMetrics(item, refMonth, 'realized', {
          selectedYear: refYear,
        })
      );
    }
    return map;
  }, [incomeEvolution, refMonth, refYear]);

  const {
    receivedIncome,
    pendingIncome,
    totalIncome,
    paidExpense,
    pendingExpense,
    realizedNet,
    projectedNet,
    pendingYield,
    receivedIncomePct,
    pendingIncomePct,
    legendCategories,
    insight,
  } = useMemo(() => {
    let recInc = 0;
    let pendInc = 0;
    let paidExp = 0;
    let pendExp = 0;

    const incomeMap = new Map<
      string,
      {
        name: string;
        color: string;
        received: number;
        pending: number;
        total: number;
      }
    >();

    for (const t of activeTransactions) {
      if (isTransferTransaction(t) || isBalanceAdjustmentTransaction(t)) continue;
      const amt = Number(t.amount);
      if (t.type === 'income') {
        if (t.is_paid) {
          recInc += amt;
        } else {
          pendInc += amt;
        }

        const { name: catName, color: catColor } = resolveIncomeCategoryMeta(t);

        const current = incomeMap.get(catName) || {
          name: catName,
          color: catColor,
          received: 0,
          pending: 0,
          total: 0,
        };

        if (t.is_paid) {
          current.received += amt;
        } else {
          current.pending += amt;
        }
        current.total += amt;
        incomeMap.set(catName, current);
      } else if (t.type === 'expense') {
        if (t.is_paid) {
          paidExp += amt;
        } else {
          pendExp += amt;
        }
      }
    }

    const pendingYield = calculatePendingProjectedYield(
      accounts,
      refMonth,
      refYear,
      currentMonth,
      year
    );

    const tIncome = recInc + pendInc;
    const tExpense = paidExp + pendExp;
    const rNet = recInc - paidExp;
    const pNet = tIncome - tExpense + pendingYield;

    const recIncPct =
      tIncome > 0
        ? Math.min(100, Math.max(0, Math.round((recInc / tIncome) * 100)))
        : 0;

    const pendingIncPct = tIncome > 0 ? Math.max(0, 100 - recIncPct) : 0;

    // Ordenação decrescente: maior para menor (Nota 03 / Sênior)
    const sortedSegments = Array.from(incomeMap.values())
      .filter((seg) => seg.total > 0)
      .sort((a, b) => {
        if (b.received !== a.received) return b.received - a.received;
        return b.pending - a.pending;
      });

    const legendCategories = sortedSegments.map((seg) => ({
      ...seg,
      percentage: recInc > 0 ? (seg.received / recInc) * 100 : 0,
    }));

    const insight = generateCategoryBreakdownInsight(
      sortedSegments.map((c) => ({ name: c.name, amount: c.received })),
      'income'
    );

    return {
      receivedIncome: recInc,
      pendingIncome: pendInc,
      totalIncome: tIncome,
      paidExpense: paidExp,
      pendingExpense: pendExp,
      realizedNet: rNet,
      projectedNet: pNet,
      pendingYield,
      receivedIncomePct: recIncPct,
      pendingIncomePct: pendingIncPct,
      legendCategories,
      insight,
    };
  }, [activeTransactions, accounts, refMonth, refYear, currentMonth, year]);

  const activePeriodText = periodLabel || `${MONTH_SHORT_NAMES[refMonth]}/${refYear}`;

  return (
    <div className="p-6 bg-[#0D121F] border border-[#1E293B] rounded-2xl space-y-5 flex flex-col justify-between shadow-sm min-w-0">
      {/* 1. Cabeçalho Executivo: Título que responde (Nota 01) e Filtro à vista (Nota 06) */}
      <div>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                Receitas por Categoria
              </span>

              {/* Filtro à vista (Nota 06) */}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#151D30] border border-[#1E293B] text-[11px] font-medium text-[#94A3B8]">
                <Filter className="w-3 h-3 text-[#FACC15]" />
                Filtro: {activePeriodText}
              </span>
            </div>

            {/* Título Conclusivo (Nota 01 / Sênior) */}
            <h3 className="font-bold text-[#F8FAFC] text-base leading-snug">
              {receivedIncome > 0 ? insight.headline : 'Entradas de Receita'}
            </h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Ranqueamento ordenado por volume de receitas recebidas no período
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {/* Seletor de Mês de Referência do Painel */}
            {!hideMonthSelector && (
              <div className="flex items-center bg-[#080B11] border border-[#1E293B] rounded-xl px-1 py-0.5 text-xs">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1 text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] rounded-lg transition"
                  title="Mês anterior"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <select
                  value={refMonth}
                  onChange={(e) => selectReferencePeriod(Number(e.target.value), refYear)}
                  className="bg-transparent text-[#F8FAFC] font-semibold text-xs px-1 py-0.5 focus:outline-none cursor-pointer"
                  title="Selecionar mês de referência"
                >
                  {MONTH_SHORT_NAMES.map((mName, idx) => (
                    <option
                      key={mName}
                      value={idx}
                      className="bg-[#0D121F] text-[#F8FAFC]"
                    >
                      {mName}/{refYear}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1 text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] rounded-lg transition"
                  title="Próximo mês"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {(receivedIncome > 0 || paidExpense > 0) && (
              <span
                className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
                  realizedNet >= 0
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                    : 'bg-rose-500/15 text-rose-400 border border-rose-500/20'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {realizedNet >= 0
                  ? `+${formatCurrency(realizedNet)} saldo`
                  : `-${formatCurrency(Math.abs(realizedNet))} saldo`}
              </span>
            )}

            {onExpandEvolution && (
              <button
                type="button"
                onClick={() => onExpandEvolution(refMonth, refYear)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#151D30] hover:bg-[#1E293B] text-emerald-400 border border-[#1E293B] rounded-xl text-xs font-semibold transition"
                title="Expandir evolução de receitas por categoria"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Evolução</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. Barra de Progresso das Receitas (Recebido vs. A Receber) */}
      <div className={`space-y-1.5 transition-opacity ${loadingCustom ? 'opacity-60' : 'opacity-100'}`}>
        <div className="flex justify-between items-center text-xs">
          <span className="flex items-center gap-1.5 font-medium text-emerald-400">
            Realização de Receitas ({activePeriodText})
            <span className="text-[11px] text-zinc-400 font-normal">
              {isPast
                ? pendingIncome > 0
                  ? `(${receivedIncomePct}% recebido • ${formatCurrency(pendingIncome)} em aberto)`
                  : '(100% recebido)'
                : `(${receivedIncomePct}% recebido)`}
            </span>
          </span>
          <span className="text-xs font-bold text-zinc-200 tabular-nums">
            {formatCurrency(receivedIncome)}{' '}
            {pendingIncome > 0 ? (
              <span className="text-zinc-500 font-normal">
                / {formatCurrency(totalIncome)}
              </span>
            ) : null}
          </span>
        </div>

        <div className="w-full h-2.5 bg-[#080B11] rounded-full overflow-hidden p-0.5 border border-[#1E293B] flex gap-0.5">
          {totalIncome > 0 ? (
            <>
              {receivedIncomePct > 0 && (
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all duration-700 shadow-sm shadow-emerald-400/20"
                  style={{ width: `${isPast && pendingIncome === 0 ? 100 : receivedIncomePct}%` }}
                  title={`Recebido: ${formatCurrency(receivedIncome)} (${receivedIncomePct}%)`}
                />
              )}
              {pendingIncomePct > 0 && (
                <div
                  className="h-full bg-amber-500/25 border border-dashed border-amber-400/40 rounded-full transition-all duration-700"
                  style={{ width: `${pendingIncomePct}%` }}
                  title={isPast ? `Não recebido no mês: ${formatCurrency(pendingIncome)}` : `A receber: ${formatCurrency(pendingIncome)} (${pendingIncomePct}%)`}
                />
              )}
            </>
          ) : (
            <div className="h-full w-full bg-zinc-800/40 rounded-full" />
          )}
        </div>
      </div>

      {/* 3. Barras Horizontais Ranqueadas (Nota 02 e 03 / Sênior) */}
      {totalIncome === 0 || legendCategories.length === 0 ? (
        <div className="py-10 flex flex-col items-center justify-center text-center text-zinc-500">
          <BarChart2 className="w-10 h-10 mb-2 opacity-30 text-zinc-400" />
          <p className="text-sm font-semibold text-zinc-300">
            Sem receitas em {activePeriodText}
          </p>
          <p className="text-xs text-zinc-500 mt-0.5">
            Lançamentos de receita aparecerão aqui ordenados por volume.
          </p>
        </div>
      ) : (
        <div className={`space-y-3 pt-1 transition-opacity ${loadingCustom ? 'opacity-60' : 'opacity-100'}`}>
          {legendCategories.slice(0, 6).map((cat, index) => {
            const isLeader = index === 0 && cat.received > 0;
            const evo = evolutionMetricsMap.get(cat.name.toLowerCase());
            const hasAvgComparison =
              evo &&
              (evo.averageStatus === 'above' || evo.averageStatus === 'below') &&
              evo.vsAveragePct !== null;

            return (
              <div key={cat.name} className="space-y-1.5 group">
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {/* Indicador de Líder (Hero Highlight) */}
                    {isLeader ? (
                      <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#080B11] bg-emerald-400 px-1.5 py-0.2 rounded shrink-0 shadow-sm">
                        <Sparkles className="w-2.5 h-2.5" />
                        Top 1
                      </span>
                    ) : (
                      <span className="w-4 text-[11px] font-semibold text-[#64748B] text-center shrink-0">
                        {index + 1}º
                      </span>
                    )}

                    <span className={`font-semibold truncate ${isLeader ? 'text-[#F8FAFC]' : 'text-[#CBD5E1]'}`}>
                      {cat.name}
                    </span>

                    {hasAvgComparison && evo && (
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 ${
                          evo.averageStatus === 'above'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                        }`}
                        title={`Média mensal desta categoria: ${formatCurrency(evo.monthlyAverage)}`}
                      >
                        {evo.averageStatus === 'above' ? (
                          <ArrowUpRight className="w-2.5 h-2.5" />
                        ) : (
                          <ArrowDownRight className="w-2.5 h-2.5" />
                        )}
                        {evo.averageStatus === 'above' ? '+' : '-'}
                        {Math.round(Math.abs(evo.vsAveragePct || 0))}% média
                      </span>
                    )}

                    {cat.pending > 0 && (
                      <span
                        className="text-[10px] text-amber-400 font-medium shrink-0"
                        title={isPast ? `Não recebido no mês: ${formatCurrency(cat.pending)}` : `A receber: ${formatCurrency(cat.pending)}`}
                      >
                        (+{formatCurrency(cat.pending)})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className={`font-bold ${isLeader ? 'text-emerald-400' : 'text-[#F8FAFC]'}`}>
                      {formatCurrency(cat.received)}
                    </span>
                    <span className={`text-[11px] w-9 text-right font-semibold ${isLeader ? 'text-emerald-400' : 'text-[#94A3B8]'}`}>
                      {cat.percentage.toFixed(0)}%
                    </span>
                  </div>
                </div>

                {/* Barra Horizontal Ordenada (Nota 02 e 03) */}
                <div className="w-full h-2 bg-[#080B11] rounded-full overflow-hidden border border-[#1E293B]">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${
                      isLeader
                        ? 'bg-emerald-400 shadow-sm shadow-emerald-400/30'
                        : 'bg-[#475569] group-hover:bg-[#64748B]'
                    }`}
                    style={{ width: `${Math.max(2, Math.min(100, cat.percentage))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Rodapé Executivo: Total Recebido vs A Receber */}
      <div className="border-t border-[#1E293B] pt-3.5 grid grid-cols-2 gap-4">
        <div>
          <span className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold block">
            Total Recebido ({activePeriodText})
          </span>
          <span className="text-base font-bold mt-0.5 block text-emerald-400 tabular-nums">
            {formatCurrency(receivedIncome)}
          </span>
          <span className="text-[10px] text-zinc-500 block truncate">
            {receivedIncomePct}% das entradas ({legendCategories.filter((c) => c.received > 0).length} categorias)
          </span>
        </div>

        <div className="text-right">
          <span className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold block">
            {isPast
              ? pendingIncome > 0
                ? `Não Recebido (${activePeriodText})`
                : `Status (${activePeriodText})`
              : `A Receber (${activePeriodText})`}
          </span>
          <span
            className={`text-base font-bold mt-0.5 block tabular-nums ${
              pendingIncome > 0 ? 'text-amber-400' : 'text-zinc-300'
            }`}
          >
            {pendingIncome > 0
              ? formatCurrency(pendingIncome)
              : isPast
              ? 'Mês Encerrado'
              : 'Tudo Liquidado'}
          </span>
          <span className="text-[10px] text-zinc-500 block truncate">
            {pendingIncome > 0
              ? `Total previsto: ${formatCurrency(totalIncome)}`
              : 'Nenhuma pendência neste mês'}
          </span>
        </div>
      </div>
    </div>
  );
}
