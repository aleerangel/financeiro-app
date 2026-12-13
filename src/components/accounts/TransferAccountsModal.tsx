'use client';

import { useState } from 'react';
import { X, ArrowLeftRight } from 'lucide-react';
import { AccountWithBalance, transferBetweenAccounts } from '@/lib/actions/accounts';
import { resolveAccountRole } from '@/lib/account-reserve-utils';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { parseCurrencyInputToNumber } from '@/lib/currency-mask';
import { formatCurrency } from '@/lib/utils';
import { getTodayYMD } from '@/lib/date-utils';
import { toast } from 'sonner';

interface TransferAccountsModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: AccountWithBalance[];
  defaultFromId?: string;
  defaultToId?: string;
  title?: string;
  onSuccess?: () => void;
}

function TransferAccountsDialog({
  onClose,
  accounts,
  defaultFromId,
  defaultToId,
  title,
  onSuccess,
}: Omit<TransferAccountsModalProps, 'isOpen'>) {
  const initialFrom =
    defaultFromId ||
    accounts.find((a) => !a.is_emergency_reserve)?.id ||
    accounts[0]?.id ||
    '';
  const initialTo =
    defaultToId ||
    accounts.find((a) => a.id !== initialFrom)?.id ||
    '';

  const [fromAccountId, setFromAccountId] = useState(initialFrom);
  const [toAccountId, setToAccountId] = useState(initialTo);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayYMD());
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseCurrencyInputToNumber(amount);
    if (!fromAccountId || !toAccountId || fromAccountId === toAccountId) {
      toast.error('Selecione contas de origem e destino diferentes.');
      return;
    }
    if (numAmount <= 0) {
      toast.error('Informe um valor maior que zero.');
      return;
    }

    try {
      setLoading(true);
      await transferBetweenAccounts({
        fromAccountId,
        toAccountId,
        amount: numAmount,
        date,
        description: description.trim() || undefined,
      });
      toast.success('Transferência realizada sem impactar receitas ou despesas do mês!');
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao realizar transferência.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-[#0D121F] border border-[#1E293B] rounded-2xl p-6 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-1">
          <div className="w-8 h-8 rounded-lg bg-[#FACC15]/10 border border-[#FACC15]/20 flex items-center justify-center text-[#FACC15]">
            <ArrowLeftRight className="w-4 h-4" />
          </div>
          <h2 className="text-lg font-bold text-[#F8FAFC]">
            {title || 'Transferir entre Contas'}
          </h2>
        </div>
        <p className="text-xs text-[#94A3B8] mb-5">
          Movimentação neutra: altera apenas o saldo das contas, sem contar como receita ou despesa do mês.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Conta de Origem (Sai de)
            </label>
            <select
              value={fromAccountId}
              onChange={(e) => setFromAccountId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50 transition"
              required
            >
              {accounts.map((acc) => {
                const role = resolveAccountRole(acc);
                const tag =
                  role === 'emergency_reserve'
                    ? '🛡️ Reserva'
                    : role === 'pocket_bills'
                    ? '📦 Caixinha Contas'
                    : role === 'pocket_goal'
                    ? '🎯 Caixinha Meta'
                    : '💵 Livre';
                return (
                  <option key={acc.id} value={acc.id}>
                    {tag}: {acc.name} — {formatCurrency(acc.current_balance)}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Conta de Destino (Entra em)
            </label>
            <select
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50 transition"
              required
            >
              {accounts.map((acc) => {
                const role = resolveAccountRole(acc);
                const tag =
                  role === 'emergency_reserve'
                    ? '🛡️ Reserva'
                    : role === 'pocket_bills'
                    ? '📦 Caixinha Contas'
                    : role === 'pocket_goal'
                    ? '🎯 Caixinha Meta'
                    : '💵 Livre';
                return (
                  <option key={acc.id} value={acc.id}>
                    {tag}: {acc.name} — {formatCurrency(acc.current_balance)}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Valor (R$)
              </label>
              <CurrencyInput
                value={amount}
                onChangeValue={(_, formatted) => setAmount(formatted)}
                placeholder="0,00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm font-bold text-[#FACC15] placeholder-[#64748B] focus:outline-none focus:border-[#FACC15]/50 transition tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Data
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50 transition"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Descrição (opcional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Aporte mensal reserva"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#FACC15]/50 transition"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2.5 text-sm text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] rounded-xl transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-[#FACC15] hover:bg-[#FDE047] text-[#080B11] font-bold text-sm rounded-xl transition shadow-lg shadow-[#FACC15]/10 disabled:opacity-50"
            >
              {loading ? 'Transferindo...' : 'Confirmar Transferência'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function TransferAccountsModal(props: TransferAccountsModalProps) {
  if (!props.isOpen) return null;

  return (
    <TransferAccountsDialog
      key={`${props.defaultFromId || 'from'}-${props.defaultToId || 'to'}`}
      onClose={props.onClose}
      accounts={props.accounts}
      defaultFromId={props.defaultFromId}
      defaultToId={props.defaultToId}
      title={props.title}
      onSuccess={props.onSuccess}
    />
  );
}
