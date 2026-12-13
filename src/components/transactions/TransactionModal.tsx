'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X, ArrowDownRight, ArrowUpRight, CreditCard as CardIcon, User, Store, Trash2 } from 'lucide-react';
import { Account, CreditCard, Category, Transaction, TransactionType, PaymentMethod, FinancialScope } from '@/types/database';
import { createTransaction, updateTransaction, deleteTransaction } from '@/lib/actions/transactions';
import { formatCurrency } from '@/lib/utils';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { numberToCurrencyInputString, parseCurrencyInputToNumber } from '@/lib/currency-mask';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { toast } from 'sonner';
import {
  isBusinessCategory,
  isBusinessTransaction,
  stripScopeTagFromNotes,
} from '@/lib/business-scope-utils';
import { splitOperationalAndReserveAccounts } from '@/lib/account-reserve-utils';
import { getTodayYMD, getZonedYMD } from '@/lib/date-utils';
import { useOptionalMobileNavigation } from '@/context/MobileNavigationContext';
import { useBusinessProfile } from '@/context/BusinessProfileContext';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction?: Transaction | null;
  accounts: Account[];
  cards: CreditCard[];
  categories: Category[];
  defaultScope?: FinancialScope;
  onSuccess?: () => void;
}

type TabType = 'expense' | 'income' | 'credit';

export function TransactionModal(props: TransactionModalProps) {
  if (!props.isOpen) return null;

  return (
    <TransactionModalDialog
      key={props.transaction ? props.transaction.id : `new-${props.defaultScope || 'personal'}`}
      {...props}
    />
  );
}

function TransactionModalDialog({
  onClose,
  transaction,
  accounts,
  cards,
  categories,
  defaultScope = 'personal',
  onSuccess,
}: TransactionModalProps) {
  const mobileNav = useOptionalMobileNavigation();
  const isEditing = !!transaction;

  const initialScope: FinancialScope = transaction
    ? isBusinessTransaction(transaction)
      ? 'business'
      : 'personal'
    : defaultScope;

  const initialTab: TabType = transaction
    ? transaction.type === 'income'
      ? 'income'
      : transaction.payment_method === 'credit'
      ? 'credit'
      : 'expense'
    : 'expense';

  const defaultBizCategory = categories.find(
    (c) => c.type === 'expense' && isBusinessCategory(c)
  );

  const { hasBusiness, businessName } = useBusinessProfile();
  const { confirm } = useConfirm();
  const router = useRouter();
  const effectiveInitialScope = hasBusiness ? initialScope : 'personal';
  const [scope, setScope] = useState<FinancialScope>(effectiveInitialScope);
  const [tab, setTab] = useState<TabType>(initialTab);
  const [description, setDescription] = useState(transaction?.description || '');
  const [amount, setAmount] = useState(() =>
    transaction?.amount ? numberToCurrencyInputString(transaction.amount) : ''
  );
  const initialDate =
    (transaction?.is_paid && transaction?.paid_at ? getZonedYMD(transaction.paid_at) : null) ||
    transaction?.due_date ||
    transaction?.transaction_date ||
    getTodayYMD();
  const [date, setDate] = useState(initialDate);
  const { operationalAccounts, isolatedAccounts } = useMemo(
    () => splitOperationalAndReserveAccounts(accounts),
    [accounts]
  );

  const [categoryId, setCategoryId] = useState<string>(
    transaction?.category_id ||
      (initialScope === 'business' && defaultBizCategory ? defaultBizCategory.id : '')
  );
  const [reservedAccountId, setReservedAccountId] = useState<string>(
    transaction?.reserved_account_id || ''
  );
  const [accountId, setAccountId] = useState<string>(
    transaction?.account_id || accounts[0]?.id || ''
  );
  const [cardId, setCardId] = useState<string>(
    transaction?.credit_card_id || cards[0]?.id || ''
  );
  const [installments, setInstallments] = useState(transaction?.total_installments || 1);
  const [isPaid, setIsPaid] = useState(transaction ? transaction.is_paid : true);
  const [notes, setNotes] = useState(stripScopeTagFromNotes(transaction?.notes));
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    if (!transaction) return;
    const ok = await confirm({
      title: 'Excluir Lançamento',
      description: `Tem certeza que deseja excluir "${transaction.description}"? Esta ação removerá o lançamento do seu extrato e atualizará os saldos.`,
      confirmLabel: 'Excluir Lançamento',
      variant: 'danger',
    });

    if (ok) {
      try {
        setDeleting(true);
        await deleteTransaction(transaction.id);
        toast.success('Lançamento excluído com sucesso!');
        if (onSuccess) onSuccess();
        onClose();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erro ao excluir lançamento.';
        setError(msg);
        toast.error(msg);
      } finally {
        setDeleting(false);
      }
    }
  };

  const handleScopeChange = (nextScope: FinancialScope) => {
    setScope(nextScope);
    if (nextScope === 'business' && tab !== 'income' && defaultBizCategory) {
      const currentCat = categories.find((c) => c.id === categoryId);
      if (!currentCat || !isBusinessCategory(currentCat)) {
        setCategoryId(defaultBizCategory.id);
      }
    }
  };

  const handleCategoryChange = (nextCatId: string) => {
    setCategoryId(nextCatId);
    const chosen = categories.find((c) => c.id === nextCatId);
    if (chosen && isBusinessCategory(chosen)) {
      setScope('business');
    }
  };

  const filteredCategories = useMemo(() => {
    const list = categories.filter((c) => {
      if (tab === 'income') return c.type === 'income' || c.type === 'both';
      return c.type === 'expense' || c.type === 'both';
    });
    const seen = new Set<string>();
    return list.filter((c) => {
      const key = `${c.name.trim().toLowerCase()}_${c.type}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [categories, tab]);

  const parsedAmount = parseCurrencyInputToNumber(amount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setError('Informe a descrição do lançamento.');
      return;
    }
    if (parsedAmount <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      let txType: TransactionType = 'expense';
      let paymentMethod: PaymentMethod = 'pix';

      if (tab === 'income') {
        txType = 'income';
        paymentMethod = 'transfer';
      } else if (tab === 'credit') {
        txType = 'expense';
        paymentMethod = 'credit';
      } else {
        txType = 'expense';
        paymentMethod = 'debit';
      }

      if (isEditing && transaction) {
        await updateTransaction(transaction.id, {
          description: description.trim(),
          amount: parsedAmount,
          type: txType,
          payment_method: paymentMethod,
          transaction_date: date,
          due_date: date,
          category_id: categoryId || null,
          account_id: tab !== 'credit' ? accountId || null : null,
          reserved_account_id:
            tab === 'expense' && !isPaid ? reservedAccountId || null : null,
          credit_card_id: tab === 'credit' ? cardId || null : null,
          is_paid: tab === 'credit' ? transaction.is_paid : isPaid,
          paid_at: tab !== 'credit' && isPaid ? `${date}T12:00:00.000Z` : undefined,
          notes: notes.trim() || null,
          scope,
        });
        toast.success('Lançamento atualizado com sucesso!');
      } else {
        await createTransaction({
          description: description.trim(),
          amount: parsedAmount,
          type: txType,
          payment_method: paymentMethod,
          transaction_date: date,
          due_date: date,
          category_id: categoryId || null,
          account_id: tab !== 'credit' ? accountId || null : null,
          reserved_account_id:
            tab === 'expense' && !isPaid ? reservedAccountId || null : null,
          credit_card_id: tab === 'credit' ? cardId || null : null,
          total_installments: tab === 'credit' ? installments : 1,
          is_paid: tab === 'credit' ? false : isPaid,
          notes: notes.trim() || null,
          scope,
        });
        toast.success(
          txType === 'income' ? 'Receita criada com sucesso!' : 'Despesa registrada com sucesso!'
        );
      }

      if (mobileNav?.notifyMutation) {
        mobileNav.notifyMutation({
          type: 'transaction',
          transaction: {
            description: description.trim(),
            amount: parsedAmount,
            type: txType,
            scope,
            payment_method: paymentMethod,
            transaction_date: date,
            due_date: date,
            category_id: categoryId || null,
            account_id: tab !== 'credit' ? accountId || null : null,
            credit_card_id: tab === 'credit' ? cardId || null : null,
            total_installments: tab === 'credit' ? installments : 1,
            is_paid: tab === 'credit' ? false : isPaid,
          },
        });
      }

      router.refresh();
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar transação.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-[#0D121F] border border-[#1E293B] rounded-3xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="text-lg font-bold text-[#F8FAFC] mb-3">
          {isEditing ? 'Editar Transação' : 'Nova Transação'}
        </h2>

        {/* Seletor de Escopo: Pessoal vs Negócio (Apenas se hasBusiness for true) */}
        {hasBusiness && (
          <div className="mb-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
              Destino do Lançamento
            </label>
            <div className="grid grid-cols-2 gap-1.5 bg-[#080B11] p-1 rounded-2xl border border-[#1E293B]">
              <button
                type="button"
                onClick={() => handleScopeChange('personal')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
                  scope === 'personal'
                    ? 'bg-[#151D30] text-[#F8FAFC] border border-[#1E293B] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                Pessoal
              </button>

              <button
                type="button"
                onClick={() => handleScopeChange('business')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition truncate ${
                  scope === 'business'
                    ? 'bg-[#FACC15]/20 text-[#FDE047] border border-[#FACC15]/40 shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{businessName}</span>
              </button>
            </div>
          </div>
        )}

        {/* Abas de Tipo */}
        <div className="grid grid-cols-3 gap-1 bg-[#080B11] p-1 rounded-2xl border border-[#1E293B] mb-5">
          <button
            type="button"
            onClick={() => setTab('expense')}
            className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              tab === 'expense'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <ArrowDownRight className="w-3.5 h-3.5" />
            Despesa
          </button>

          <button
            type="button"
            onClick={() => setTab('credit')}
            className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              tab === 'credit'
                ? 'bg-[#6366F1]/20 text-[#A5B4FC] border border-[#6366F1]/30'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <CardIcon className="w-3.5 h-3.5" />
            Cartão
          </button>

          <button
            type="button"
            onClick={() => setTab('income')}
            className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold transition ${
              tab === 'income'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            Receita
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-xs text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Campo de Valor em Destaque */}
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">Valor (R$)</label>
            <CurrencyInput
              value={amount}
              onChangeValue={(_, formatted) => setAmount(formatted)}
              placeholder="0,00"
              className={`w-full text-2xl sm:text-3xl font-extrabold px-4 py-3 rounded-2xl bg-[#080B11] border border-[#1E293B] focus:outline-none transition tabular-nums ${
                tab === 'income'
                  ? 'text-emerald-400 focus:border-emerald-500'
                  : tab === 'credit'
                  ? 'text-[#A5B4FC] focus:border-[#6366F1]'
                  : 'text-rose-400 focus:border-rose-500'
              }`}
              required
              autoFocus
            />
          </div>

          {/* Descrição */}
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Descrição</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Supermercado, Almoço, Salário"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] placeholder-slate-500 focus:outline-none focus:border-[#FACC15]/50 transition"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Data da Compra */}
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Data</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50 transition"
                required
              />
            </div>

            {/* Categoria */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#94A3B8]">Categoria</label>
                <Link
                  href="/categorias"
                  className="text-[11px] text-[#FACC15] hover:text-[#FDE047] font-medium"
                >
                  Gerenciar
                </Link>
              </div>
              <select
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50 transition"
              >
                <option value="">Selecione...</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isBusinessCategory(c) ? `✂️ ${c.name}` : c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Seletor de Conta ou Cartão de Crédito */}
          {tab === 'credit' ? (
            <div className="space-y-3 p-4 bg-[#6366F1]/10 border border-[#6366F1]/30 rounded-2xl">
              <div>
                <label className="block text-xs font-medium text-[#A5B4FC] mb-1.5">
                  Cartão de Crédito
                </label>
                <select
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#6366F1] transition"
                >
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (Vence dia {c.due_day})
                    </option>
                  ))}
                </select>
              </div>

              {!isEditing && (
                <div>
                  <label className="block text-xs font-medium text-[#A5B4FC] mb-1.5">
                    Número de Parcelas
                  </label>
                  <select
                    value={installments}
                    onChange={(e) => setInstallments(parseInt(e.target.value) || 1)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#6366F1] transition tabular-nums"
                  >
                    <option value={1}>1x à vista ({formatCurrency(parsedAmount)})</option>
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24].map((num) => (
                      <option key={num} value={num}>
                        {num}x de {formatCurrency(parsedAmount > 0 ? parsedAmount / num : 0)}
                      </option>
                    ))}
                  </select>
                  {installments > 1 && (
                    <p className="text-[11px] text-[#A5B4FC]/80 mt-1.5">
                      💡 O sistema gerará automaticamente as {installments} parcelas nos meses subsequentes.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Conta</label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50 transition"
                >
                  {(operationalAccounts.length > 0 ? operationalAccounts : accounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Status</label>
                <select
                  value={isPaid ? 'true' : 'false'}
                  onChange={(e) => setIsPaid(e.target.value === 'true')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#FACC15]/50 transition"
                >
                  <option value="true">{tab === 'income' ? 'Recebido' : 'Pago'}</option>
                  <option value="false">{tab === 'income' ? 'A Receber' : 'Pendente'}</option>
                </select>
              </div>
            </div>
          )}

          {/* Dinheiro Separado na Caixinha (apenas para saídas pendentes fora do cartão) */}
          {tab === 'expense' && !isPaid && isolatedAccounts.length > 0 && (
            <div className="p-3 bg-[#080B11]/80 border border-sky-500/25 rounded-xl space-y-1.5">
              <label className="block text-[11px] font-semibold text-sky-300">
                📦 Dinheiro já separado em caixinha? (opcional)
              </label>
              <select
                value={reservedAccountId}
                onChange={(e) => setReservedAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D121F] border border-[#1E293B] text-xs text-[#F8FAFC] focus:outline-none focus:border-sky-400/50 transition"
              >
                <option value="">Não separado (sairá da conta livre)</option>
                {isolatedAccounts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-[#94A3B8]">
                Continua pendente, não desconta duas vezes do saldo livre e debita desta caixinha ao pagar.
              </p>
            </div>
          )}

          {/* Observações */}
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Observações (opcional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Comentários adicionais..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B11] border border-[#1E293B] text-sm text-[#F8FAFC] placeholder-slate-500 focus:outline-none focus:border-[#FACC15]/50 transition"
            />
          </div>

          <div className="pt-2 flex items-center justify-between gap-2">
            {isEditing ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={loading || deleting}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 rounded-xl transition cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deleting ? 'Excluindo...' : 'Excluir'}</span>
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={loading || deleting}
                className="px-4 py-2.5 text-sm text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading || deleting}
                className={`px-5 py-2.5 font-bold text-sm rounded-xl transition disabled:opacity-50 cursor-pointer ${
                  tab === 'income'
                    ? 'bg-emerald-400 hover:bg-emerald-300 text-[#080B11]'
                    : tab === 'credit'
                    ? 'bg-[#6366F1] hover:bg-[#818CF8] text-white shadow-md shadow-[#6366F1]/20'
                    : 'bg-rose-500 hover:bg-rose-400 text-white shadow-md shadow-rose-500/20'
                }`}
              >
                {loading ? 'Salvando...' : isEditing ? 'Atualizar Transação' : 'Confirmar Lançamento'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
