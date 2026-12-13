'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Plus, Wallet, Landmark, PiggyBank, TrendingUp, MoreVertical, Pencil, Trash2, Sparkles, ShieldCheck, ArrowLeftRight, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { AccountWithBalance, deleteAccount } from '@/lib/actions/accounts';
import { splitOperationalAndReserveAccounts, resolveAccountRole } from '@/lib/account-reserve-utils';
import { formatCurrency } from '@/lib/utils';

const AccountModal = dynamic(
  () => import('./AccountModal').then((m) => m.AccountModal),
  { ssr: false }
);

const EditAccountBalanceModal = dynamic(
  () =>
    import('./EditAccountBalanceModal').then((m) => m.EditAccountBalanceModal),
  { ssr: false }
);

const TransferAccountsModal = dynamic(
  () =>
    import('./TransferAccountsModal').then((m) => m.TransferAccountsModal),
  { ssr: false }
);

interface AccountsListProps {
  initialAccounts: AccountWithBalance[];
}

export function AccountsList({ initialAccounts }: AccountsListProps) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const [modalOpen, setModalOpen] = useState(false);
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);
  const [balanceModalMode, setBalanceModalMode] = useState<'yield' | 'adjust'>('yield');
  const [accountToEdit, setAccountToEdit] = useState<AccountWithBalance | null>(null);
  const [accountToAdjustBalance, setAccountToAdjustBalance] = useState<AccountWithBalance | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [transferModalState, setTransferModalState] = useState<{
    isOpen: boolean;
    fromId?: string;
    toId?: string;
    title?: string;
  }>({ isOpen: false });

  const {
    operationalAccounts,
    pocketAccounts,
    reserveAccounts,
    operationalBalance,
    pocketsBalance,
    reserveBalance,
    totalPatrimonyBalance,
    reserveTarget,
    reserveProgressPct,
  } = splitOperationalAndReserveAccounts(initialAccounts);

  const totalBalance = operationalBalance;
  const totalYieldMonth = operationalAccounts.reduce((acc, curr) => acc + (curr.total_yield_current_month || 0), 0);
  const totalYieldAllTime = operationalAccounts.reduce((acc, curr) => acc + (curr.total_yield_all_time || 0), 0);
  const totalEstimatedMonthlyYield = operationalAccounts.reduce((acc, curr) => acc + (curr.estimated_monthly_yield || 0), 0);
  const totalEstimatedYearlyYield = operationalAccounts.reduce((acc, curr) => acc + (curr.estimated_yearly_yield || 0), 0);

  const getAccountIcon = (type: string) => {
    switch (type) {
      case 'wallet':
        return Wallet;
      case 'savings':
        return PiggyBank;
      case 'investment':
        return TrendingUp;
      default:
        return Landmark;
    }
  };

  const getAccountTypeLabel = (type: string) => {
    switch (type) {
      case 'wallet':
        return 'Carteira / Dinheiro';
      case 'savings':
        return 'Poupança';
      case 'investment':
        return 'Investimento';
      default:
        return 'Conta Corrente';
    }
  };

  const handleEdit = (acc: AccountWithBalance) => {
    setAccountToEdit(acc);
    setModalOpen(true);
    setActiveMenuId(null);
  };

  const handleOpenBalanceModal = (acc: AccountWithBalance, mode: 'yield' | 'adjust') => {
    setAccountToAdjustBalance(acc);
    setBalanceModalMode(mode);
    setBalanceModalOpen(true);
    setActiveMenuId(null);
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({
      title: 'Excluir Conta',
      description: 'Tem certeza que deseja excluir esta conta? As transações vinculadas perderão a referência da conta.',
      confirmLabel: 'Excluir Conta',
      variant: 'danger',
    });

    if (ok) {
      try {
        setDeletingId(id);
        await deleteAccount(id);
        toast.success('Conta excluída com sucesso!');
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao excluir conta');
      } finally {
        setDeletingId(null);
        setActiveMenuId(null);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Resumo Consolidado e Rendimentos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="flex flex-col justify-between gap-4 p-5 bg-[#0D121F] border border-[#1E293B] rounded-2xl">
          <div>
            <span className="text-xs uppercase tracking-wider text-[#94A3B8] font-semibold">
              Saldo Livre em Contas
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#F8FAFC] mt-1 tabular-nums">
              {formatCurrency(totalBalance)}
            </h2>
            <p className="text-[11px] text-[#94A3B8] mt-1 tabular-nums">
              Caixinhas: <strong className="text-sky-300">{formatCurrency(pocketsBalance)}</strong> • Reserva:{' '}
              <strong className="text-[#FACC15]">{formatCurrency(reserveBalance)}</strong>
            </p>
            <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
              Total Geral: <strong className="text-[#CBD5E1]">{formatCurrency(totalPatrimonyBalance)}</strong>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setAccountToEdit(null);
                setModalOpen(true);
              }}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FACC15] hover:bg-[#FDE047] active:bg-[#EAB308] text-[#080B11] font-bold text-sm rounded-xl transition shadow-lg shadow-[#FACC15]/20"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              Nova Conta
            </button>
            {initialAccounts.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  setTransferModalState({
                    isOpen: true,
                    title: 'Transferir entre Contas',
                  })
                }
                className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#151D30] hover:bg-[#1E293B] text-[#F8FAFC] border border-[#1E293B] font-semibold text-sm rounded-xl transition"
                title="Transferir entre contas sem contar como gasto ou receita"
              >
                <ArrowLeftRight className="w-4 h-4 text-[#FACC15]" />
                Transferir
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 p-5 bg-[#0D121F] border border-emerald-500/20 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-emerald-400 font-semibold">
              Juros / Rendimentos Ganhos
            </span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-emerald-400 tabular-nums">
              +{formatCurrency(totalYieldMonth)}
            </p>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              Rendido neste mês • Histórico total:{' '}
              <span className="text-[#F8FAFC] font-semibold tabular-nums">+{formatCurrency(totalYieldAllTime)}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 p-5 bg-[#0D121F] border border-[#1E293B] rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-[#94A3B8] font-semibold">
              Projeção Estimada (CDI / Juros)
            </span>
            <TrendingUp className="w-4 h-4 text-[#6366F1]" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#A5B4FC] tabular-nums">
              +{formatCurrency(totalEstimatedMonthlyYield)}
              <span className="text-xs font-normal text-[#94A3B8] ml-1">/mês</span>
            </p>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              Em 12 meses mantendo o saldo:{' '}
              <span className="text-emerald-400 font-semibold tabular-nums">+{formatCurrency(totalEstimatedYearlyYield)}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Grid de Contas Operacionais */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {operationalAccounts.map((account) => {
          const Icon = getAccountIcon(account.type);
          const hasYieldConfig = Boolean(
            account.yield_type && account.yield_type !== 'none' && (account.yield_rate ?? 0) > 0
          );
          const hasRecordedYield = account.total_yield_all_time > 0 || account.total_yield_current_month > 0;

          return (
            <div
              key={account.id}
              className="relative p-5 bg-[#0D121F] border border-[#1E293B] rounded-2xl hover:border-[#FACC15]/40 transition flex flex-col justify-between space-y-4 group"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-100 shadow-md"
                    style={{ backgroundColor: account.color || '#6366f1' }}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-[#F8FAFC] text-base">{account.name}</h3>
                      {hasYieldConfig && (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full">
                          {account.yield_label}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#94A3B8]">{getAccountTypeLabel(account.type)}</p>
                  </div>
                </div>

                <div className="relative">
                  <button
                    onClick={() => setActiveMenuId(activeMenuId === account.id ? null : account.id)}
                    className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {activeMenuId === account.id && (
                    <div className="absolute right-0 top-8 z-20 w-44 bg-[#080B11] border border-[#1E293B] rounded-xl py-1 shadow-xl text-xs">
                      <button
                        onClick={() => handleOpenBalanceModal(account, 'yield')}
                        className="w-full px-3 py-2 text-left text-emerald-400 hover:bg-[#151D30] flex items-center gap-2 font-medium"
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                        Lançar Rendimento
                      </button>
                      <button
                        onClick={() => handleOpenBalanceModal(account, 'adjust')}
                        className="w-full px-3 py-2 text-left text-[#F8FAFC] hover:bg-[#151D30] flex items-center gap-2"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Ajustar Saldo Base
                      </button>
                      <button
                        onClick={() => handleEdit(account)}
                        className="w-full px-3 py-2 text-left text-[#F8FAFC] hover:bg-[#151D30] flex items-center gap-2"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Editar Conta / CDI
                      </button>
                      <button
                        onClick={() => handleDelete(account.id)}
                        disabled={deletingId === account.id}
                        className="w-full px-3 py-2 text-left text-rose-400 hover:bg-[#151D30] flex items-center gap-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletingId === account.id ? 'Excluindo...' : 'Excluir'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Bloco de Rendimentos & Projeção da Conta */}
              {(hasYieldConfig || hasRecordedYield) && (
                <div className="p-3 bg-[#080B11] border border-[#1E293B] rounded-xl space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#94A3B8]">Rendido no mês:</span>
                    <span className="font-semibold text-emerald-400 tabular-nums">
                      +{formatCurrency(account.total_yield_current_month)}
                    </span>
                  </div>
                  {account.total_yield_all_time > 0 && (
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#64748B]">Acumulado histórico:</span>
                      <span className="font-medium text-[#F8FAFC] tabular-nums">
                        +{formatCurrency(account.total_yield_all_time)}
                      </span>
                    </div>
                  )}
                  {hasYieldConfig && account.current_balance > 0 && (
                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#1E293B]">
                      <span className="text-[#64748B]">Projeção +30 dias:</span>
                      <span className="font-medium text-[#A5B4FC] tabular-nums">
                        +{formatCurrency(account.estimated_monthly_yield)}/mês
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="border-t border-[#1E293B] pt-3 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-[#94A3B8] block">Saldo Atual</span>
                  <button
                    type="button"
                    onClick={() => handleOpenBalanceModal(account, 'adjust')}
                    className="group/btn flex items-center gap-1.5 hover:text-[#FACC15] transition"
                    title="Clique para atualizar ou ajustar o saldo"
                  >
                    <span
                      className={`text-lg font-bold tabular-nums ${
                        account.current_balance >= 0 ? 'text-[#F8FAFC] group-hover/btn:text-[#FACC15]' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(account.current_balance)}
                    </span>
                    <Pencil className="w-3.5 h-3.5 text-[#64748B] group-hover/btn:text-[#FACC15] opacity-60 group-hover/btn:opacity-100 transition" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenBalanceModal(account, 'yield')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#151D30] hover:bg-[#1E293B] text-emerald-400 border border-[#1E293B] rounded-xl text-xs font-semibold transition"
                  title="Registrar juros / rendimento desta conta"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  + Rendimento
                </button>
              </div>
            </div>
          );
        })}

        {operationalAccounts.length === 0 && (
          <div className="col-span-full py-12 text-center text-[#64748B] bg-[#0D121F] border border-dashed border-[#1E293B] rounded-2xl">
            <Landmark className="w-10 h-10 mx-auto mb-2 opacity-40" />
            <p className="text-sm font-medium">Nenhuma conta operacional encontrada.</p>
            <p className="text-xs text-[#64748B] mt-1">Clique em &quot;Nova Conta&quot; para cadastrar sua primeira carteira ou banco.</p>
          </div>
        )}
      </div>

      {/* Seção: Caixinhas (Contas & Objetivos) */}
      <div className="p-5 bg-[#0D121F] border border-sky-500/25 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-sky-400 shrink-0">
              <PiggyBank className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[#F8FAFC]">Caixinhas</h2>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-sky-500/10 text-sky-300 border border-sky-500/25 rounded-full">
                  Separadas do Saldo Livre
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Organize valores para pagar contas futuras (ex: financiamento) ou realizar objetivos (ex: casamento).
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <span className="text-[11px] uppercase tracking-wider text-[#94A3B8] font-semibold block">
              Total em Caixinhas
            </span>
            <span className="text-2xl font-extrabold text-sky-300 tabular-nums">
              {formatCurrency(pocketsBalance)}
            </span>
          </div>
        </div>

        {pocketAccounts.length === 0 ? (
          <div className="py-5 px-4 text-center bg-[#080B11]/60 border border-dashed border-[#1E293B] rounded-xl">
            <p className="text-xs text-[#94A3B8]">
              Nenhuma caixinha criada ainda. Crie uma conta com função &ldquo;Caixinha Contas&rdquo; ou &ldquo;Caixinha Meta&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setAccountToEdit(null);
                setModalOpen(true);
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-sky-300 hover:text-sky-200 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Criar Caixinha
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pocketAccounts.map((account) => {
              const firstOperational = operationalAccounts[0];
              const role = resolveAccountRole(account);
              const target = Number(account.emergency_target_amount || 0);
              const pct =
                target > 0
                  ? Math.min(100, Math.max(0, Math.round((account.current_balance / target) * 100)))
                  : 0;
              const hasYieldConfig = Boolean(
                account.yield_type && account.yield_type !== 'none' && (account.yield_rate ?? 0) > 0
              );

              return (
                <div
                  key={account.id}
                  className="relative p-4 bg-[#080B11] border border-[#1E293B] rounded-xl flex flex-col justify-between space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-[#F8FAFC] text-sm truncate">{account.name}</h3>
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-sky-500/10 text-sky-300 border border-sky-500/20 rounded-full">
                          {role === 'pocket_bills' ? 'Contas' : 'Objetivo'}
                        </span>
                        {hasYieldConfig && (
                          <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full">
                            {account.yield_label}
                          </span>
                        )}
                      </div>
                      {target > 0 && (
                        <p className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
                          Meta: {formatCurrency(target)} ({pct}%)
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEdit(account)}
                        className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition"
                        title="Editar Caixinha"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenBalanceModal(account, 'yield')}
                        className="p-1.5 text-emerald-400 hover:bg-[#151D30] rounded-lg transition"
                        title="Lançar Rendimento"
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {target > 0 && (
                    <div className="w-full h-1.5 bg-[#1E293B] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-400 rounded-full transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-[#1E293B] gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenBalanceModal(account, 'adjust')}
                      className="text-left group/res"
                      title="Clique para ajustar saldo"
                    >
                      <span className="text-[10px] text-[#94A3B8] block">Saldo na Caixinha</span>
                      <span className="text-base font-extrabold text-sky-300 group-hover/res:underline tabular-nums">
                        {formatCurrency(account.current_balance)}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      {firstOperational && (
                        <button
                          type="button"
                          onClick={() =>
                            setTransferModalState({
                              isOpen: true,
                              fromId: firstOperational.id,
                              toId: account.id,
                              title: `Guardar em ${account.name}`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 rounded-lg text-[11px] font-bold transition"
                        >
                          <ArrowUpRight className="w-3 h-3" />
                          Guardar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setTransferModalState({
                            isOpen: true,
                            fromId: account.id,
                            toId: firstOperational?.id,
                            title: `Transferir de ${account.name}`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#151D30] hover:bg-[#1E293B] text-[#F8FAFC] border border-[#1E293B] rounded-lg text-[11px] font-semibold transition"
                      >
                        <ArrowDownLeft className="w-3 h-3" />
                        Mover
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Seção Isolada: Reserva de Emergência */}
      <div className="p-5 bg-[#0D121F] border border-[#FACC15]/25 rounded-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/10 border border-[#FACC15]/25 flex items-center justify-center text-[#FACC15] shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[#F8FAFC]">
                  Reserva de Emergência
                </h2>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#FACC15]/10 text-[#FACC15] border border-[#FACC15]/25 rounded-full">
                  Isolada do Saldo Livre
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Valores protegidos: não entram no saldo disponível, no &ldquo;Quanto posso gastar?&rdquo; nem nas receitas do mês.
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <span className="text-[11px] uppercase tracking-wider text-[#94A3B8] font-semibold block">
              Total Guardado
            </span>
            <span className="text-2xl font-extrabold text-[#FACC15] tabular-nums">
              {formatCurrency(reserveBalance)}
            </span>
          </div>
        </div>

        {reserveTarget > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-[#94A3B8] font-medium">
                Progresso da Meta: <strong className="text-[#F8FAFC]">{reserveProgressPct}%</strong>
              </span>
              <span className="text-[#94A3B8]">
                Meta: <strong className="text-[#F8FAFC]">{formatCurrency(reserveTarget)}</strong>
              </span>
            </div>
            <div className="w-full h-2.5 bg-[#080B11] rounded-full overflow-hidden border border-[#1E293B]">
              <div
                className="h-full bg-[#FACC15] rounded-full transition-all duration-500"
                style={{ width: `${reserveProgressPct}%` }}
              />
            </div>
          </div>
        )}

        {reserveAccounts.length === 0 ? (
          <div className="py-6 px-4 text-center bg-[#080B11]/60 border border-dashed border-[#1E293B] rounded-xl">
            <p className="text-xs text-[#94A3B8]">
              Nenhuma conta marcada como Reserva de Emergência ainda.
            </p>
            <button
              type="button"
              onClick={() => {
                setAccountToEdit(null);
                setModalOpen(true);
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#FACC15] hover:text-[#FDE047] transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Criar ou marcar conta como Reserva
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reserveAccounts.map((account) => {
              const firstOperational = operationalAccounts[0];
              const hasYieldConfig = Boolean(
                account.yield_type && account.yield_type !== 'none' && (account.yield_rate ?? 0) > 0
              );

              return (
                <div
                  key={account.id}
                  className="relative p-4 bg-[#080B11] border border-[#1E293B] rounded-xl flex flex-col justify-between space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-[#F8FAFC] text-sm truncate">{account.name}</h3>
                        {hasYieldConfig && (
                          <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full">
                            {account.yield_label}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#94A3B8]">
                        {getAccountTypeLabel(account.type)}
                        {account.emergency_target_amount
                          ? ` • Meta: ${formatCurrency(Number(account.emergency_target_amount))}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEdit(account)}
                        className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition"
                        title="Editar Reserva"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenBalanceModal(account, 'yield')}
                        className="p-1.5 text-emerald-400 hover:bg-[#151D30] rounded-lg transition"
                        title="Lançar Rendimento na Reserva"
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#1E293B] gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenBalanceModal(account, 'adjust')}
                      className="text-left group/res"
                      title="Clique para ajustar saldo da reserva"
                    >
                      <span className="text-[10px] text-[#94A3B8] block">Saldo Protegido</span>
                      <span className="text-base font-extrabold text-[#FACC15] group-hover/res:underline tabular-nums">
                        {formatCurrency(account.current_balance)}
                      </span>
                    </button>

                    {firstOperational && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setTransferModalState({
                              isOpen: true,
                              fromId: firstOperational.id,
                              toId: account.id,
                              title: `Aportar em ${account.name}`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FACC15]/15 hover:bg-[#FACC15]/25 text-[#FACC15] border border-[#FACC15]/30 rounded-lg text-[11px] font-bold transition"
                        >
                          <ArrowUpRight className="w-3 h-3" />
                          Aportar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setTransferModalState({
                              isOpen: true,
                              fromId: account.id,
                              toId: firstOperational.id,
                              title: `Resgatar de ${account.name}`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#151D30] hover:bg-[#1E293B] text-[#F8FAFC] border border-[#1E293B] rounded-lg text-[11px] font-semibold transition"
                        >
                          <ArrowDownLeft className="w-3 h-3" />
                          Resgatar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <TransferAccountsModal
        isOpen={transferModalState.isOpen}
        onClose={() => setTransferModalState({ isOpen: false })}
        accounts={initialAccounts}
        defaultFromId={transferModalState.fromId}
        defaultToId={transferModalState.toId}
        title={transferModalState.title}
        onSuccess={() => router.refresh()}
      />

      <AccountModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          router.refresh();
        }}
        accountToEdit={accountToEdit}
      />

      <EditAccountBalanceModal
        isOpen={balanceModalOpen}
        onClose={() => {
          setBalanceModalOpen(false);
          setAccountToAdjustBalance(null);
        }}
        account={accountToAdjustBalance}
        defaultMode={balanceModalMode}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}

