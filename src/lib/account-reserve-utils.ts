import { AccountRole } from '@/types/database';

export const TRANSFER_TAG = '[Transferência]';
export const BALANCE_ADJUSTMENT_TAG = '[Ajuste de Saldo]';

export interface ReserveAccountLike {
  id: string;
  account_role?: AccountRole | null;
  is_emergency_reserve?: boolean | null;
  emergency_target_amount?: number | null;
  current_balance?: number | null;
}

export function resolveAccountRole(
  account?: ReserveAccountLike | null
): AccountRole {
  if (!account) return 'operational';
  if (
    account.account_role === 'pocket_bills' ||
    account.account_role === 'pocket_goal' ||
    account.account_role === 'emergency_reserve'
  ) {
    return account.account_role;
  }
  if (account.is_emergency_reserve) {
    return 'emergency_reserve';
  }
  return 'operational';
}

export function isEmergencyReserveAccount(
  account?: ReserveAccountLike | null
): boolean {
  return resolveAccountRole(account) !== 'operational';
}

export function isPocketAccount(account?: ReserveAccountLike | null): boolean {
  const role = resolveAccountRole(account);
  return role === 'pocket_bills' || role === 'pocket_goal';
}

export function splitOperationalAndReserveAccounts<T extends ReserveAccountLike>(
  accounts: T[]
): {
  operationalAccounts: T[];
  pocketAccounts: T[];
  billPocketAccounts: T[];
  goalPocketAccounts: T[];
  reserveAccounts: T[];
  isolatedAccounts: T[];
  operationalBalance: number;
  pocketsBalance: number;
  reserveBalance: number;
  totalPatrimonyBalance: number;
  reserveTarget: number;
  reserveProgressPct: number;
} {
  const operationalAccounts: T[] = [];
  const pocketAccounts: T[] = [];
  const billPocketAccounts: T[] = [];
  const goalPocketAccounts: T[] = [];
  const reserveAccounts: T[] = [];
  const isolatedAccounts: T[] = [];

  let operationalBalance = 0;
  let pocketsBalance = 0;
  let reserveBalance = 0;
  let reserveTarget = 0;

  for (const acc of accounts) {
    const balance = Number(acc.current_balance || 0);
    const role = resolveAccountRole(acc);

    if (role === 'operational') {
      operationalAccounts.push(acc);
      operationalBalance += balance;
    } else if (role === 'emergency_reserve') {
      reserveAccounts.push(acc);
      isolatedAccounts.push(acc);
      reserveBalance += balance;
      reserveTarget += Math.max(0, Number(acc.emergency_target_amount || 0));
    } else {
      pocketAccounts.push(acc);
      isolatedAccounts.push(acc);
      pocketsBalance += balance;
      if (role === 'pocket_bills') {
        billPocketAccounts.push(acc);
      } else {
        goalPocketAccounts.push(acc);
      }
    }
  }

  const totalPatrimonyBalance = operationalBalance + pocketsBalance + reserveBalance;

  const reserveProgressPct =
    reserveTarget > 0
      ? Math.min(100, Math.max(0, Math.round((reserveBalance / reserveTarget) * 100)))
      : 0;

  return {
    operationalAccounts,
    pocketAccounts,
    billPocketAccounts,
    goalPocketAccounts,
    reserveAccounts,
    isolatedAccounts,
    operationalBalance,
    pocketsBalance,
    reserveBalance,
    totalPatrimonyBalance,
    reserveTarget,
    reserveProgressPct,
  };
}

/**
 * Retorna um Set com os IDs das contas isoladas (Caixinhas e Reserva de Emergência).
 */
export function getReserveAccountIdSet(accounts: ReserveAccountLike[]): Set<string> {
  const ids = new Set<string>();
  for (const acc of accounts) {
    if (isEmergencyReserveAccount(acc)) {
      ids.add(acc.id);
    }
  }
  return ids;
}

export function isTransferTransaction(
  tx: { type: string; notes?: string | null }
): boolean {
  if (tx.type === 'transfer') return true;
  return Boolean(tx.notes && tx.notes.includes(TRANSFER_TAG));
}

export function isBalanceAdjustmentTransaction(
  tx: { notes?: string | null }
): boolean {
  return Boolean(tx.notes && tx.notes.includes(BALANCE_ADJUSTMENT_TAG));
}

/**
 * Identifica se uma transação é um movimento interno isolado de uma Caixinha/Reserva,
 * uma transferência entre contas ou um ajuste de saldo, devendo ser excluída dos totais de Receitas/Despesas.
 */
export function isIsolatedReserveTransaction(
  tx: { type: string; account_id?: string | null; credit_card_id?: string | null; notes?: string | null },
  reserveAccountIds: Set<string>
): boolean {
  if (isTransferTransaction(tx) || isBalanceAdjustmentTransaction(tx)) return true;
  if (tx.credit_card_id) return false;
  if (reserveAccountIds.size === 0) return false;
  if (!tx.account_id) return false;
  return reserveAccountIds.has(tx.account_id);
}
