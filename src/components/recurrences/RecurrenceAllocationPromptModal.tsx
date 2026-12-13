'use client';

import { useState } from 'react';
import { X, PiggyBank, Check, ArrowRight } from 'lucide-react';
import { Account, RecurrenceAllocationRule } from '@/types/database';
import { transferBetweenAccounts } from '@/lib/actions/accounts';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { numberToCurrencyInputString, parseCurrencyInputToNumber } from '@/lib/currency-mask';
import { getTodayYMD } from '@/lib/date-utils';
import { toast } from 'sonner';

interface RecurrenceAllocationPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  incomeDescription: string;
  sourceAccountId: string | null;
  accounts: Account[];
  rules: RecurrenceAllocationRule[];
  onSuccess?: () => void;
}

interface EditableRule extends RecurrenceAllocationRule {
  selected: boolean;
  amountText: string;
}

function RecurrenceAllocationPromptDialog({
  onClose,
  incomeDescription,
  sourceAccountId,
  accounts,
  rules,
  onSuccess,
}: Omit<RecurrenceAllocationPromptModalProps, 'isOpen'>) {
  const defaultOrigin =
    sourceAccountId ||
    accounts.find((a) => !a.is_emergency_reserve && (!a.account_role || a.account_role === 'operational'))?.id ||
    accounts[0]?.id ||
    '';

  const [originId, setOriginId] = useState(defaultOrigin);
  const [items, setItems] = useState<EditableRule[]>(() =>
    rules.map((r) => ({
      ...r,
      selected: true,
      amountText: numberToCurrencyInputString(r.amount),
    }))
  );
  const [saving, setSaving] = useState(false);

  const selectedCount = items.filter((i) => i.selected).length;

  const toggleItem = (idx: number) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, selected: !item.selected } : item))
    );
  };

  const updateAmount = (idx: number, formatted: string) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, amountText: formatted } : item))
    );
  };

  const handleConfirm = async () => {
    const toTransfer = items
      .filter((i) => i.selected && i.target_account_id !== originId)
      .map((i) => ({
        targetAccountId: i.target_account_id,
        amount: parseCurrencyInputToNumber(i.amountText),
        label: i.label,
      }))
      .filter((i) => i.amount > 0);

    if (toTransfer.length === 0) {
      onClose();
      return;
    }

    if (!originId) {
      toast.error('Selecione a conta onde o recebimento entrou.');
      return;
    }

    try {
      setSaving(true);
      const todayStr = getTodayYMD();
      await Promise.all(
        toTransfer.map((t) =>
          transferBetweenAccounts({
            fromAccountId: originId,
            toAccountId: t.targetAccountId,
            amount: t.amount,
            date: todayStr,
            description: t.label
              ? `Separação: ${t.label} (${incomeDescription})`
              : `Separação automática (${incomeDescription})`,
          })
        )
      );
      toast.success(
        `${toTransfer.length} ${toTransfer.length === 1 ? 'separação realizada' : 'separações realizadas'} com sucesso!`
      );
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao separar valores.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-[#0D121F] border border-[#FACC15]/30 rounded-2xl p-6 shadow-2xl relative space-y-4">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3 pr-6">
          <div className="w-9 h-9 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/30 flex items-center justify-center text-[#FACC15] shrink-0">
            <PiggyBank className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#F8FAFC]">
              Separar dinheiro nas caixinhas?
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5 leading-snug">
              Você recebeu <strong className="text-[#F8FAFC]">{incomeDescription}</strong>. Deseja já transferir as metas configuradas?
            </p>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
            Sair da conta
          </label>
          <select
            value={originId}
            onChange={(e) => setOriginId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#080B11] border border-[#1E293B] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          {items.map((item, idx) => {
            const targetAcc = accounts.find((a) => a.id === item.target_account_id);
            if (!targetAcc) return null;

            return (
              <div
                key={`${item.target_account_id}-${idx}`}
                className={`p-3 rounded-xl border flex items-center gap-2.5 transition ${
                  item.selected
                    ? 'bg-[#080B11] border-[#1E293B]'
                    : 'bg-[#080B11]/40 border-[#1E293B]/50 opacity-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleItem(idx)}
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                    item.selected
                      ? 'bg-[#FACC15] border-[#FACC15] text-[#080B11]'
                      : 'bg-transparent border-[#334155] text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1 text-xs font-bold text-[#F8FAFC] truncate">
                    <ArrowRight className="w-3 h-3 text-sky-400 shrink-0" />
                    <span className="truncate">{targetAcc.name}</span>
                  </div>
                  {item.label && (
                    <span className="text-[10px] text-[#94A3B8] block truncate">
                      Para: {item.label}
                    </span>
                  )}
                </div>

                <div className="w-28 shrink-0">
                  <CurrencyInput
                    value={item.amountText}
                    disabled={!item.selected}
                    onChangeValue={(_, formatted) => updateAmount(idx, formatted)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D121F] border border-[#1E293B] text-xs font-bold text-[#FACC15] text-right focus:outline-none focus:border-[#FACC15]/50 tabular-nums"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-1 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2.5 text-xs font-semibold text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] rounded-xl transition"
          >
            Agora Não
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving || selectedCount === 0}
            className="px-4 py-2.5 bg-[#FACC15] hover:bg-[#FDE047] text-[#080B11] font-bold text-xs rounded-xl transition shadow-lg shadow-[#FACC15]/15 disabled:opacity-40"
          >
            {saving ? 'Separando...' : 'Separar Agora'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function RecurrenceAllocationPromptModal(props: RecurrenceAllocationPromptModalProps) {
  if (!props.isOpen || props.rules.length === 0) return null;

  return (
    <RecurrenceAllocationPromptDialog
      key={`${props.incomeDescription}-${props.rules.length}`}
      onClose={props.onClose}
      incomeDescription={props.incomeDescription}
      sourceAccountId={props.sourceAccountId}
      accounts={props.accounts}
      rules={props.rules}
      onSuccess={props.onSuccess}
    />
  );
}
