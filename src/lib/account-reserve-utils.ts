import { Account } from '@/types/database';

export const TRANSFER_TAG = '[Transferência]';

export interface ReserveAccountLike {
  id: string;
  is_emergency_reserve?: boolean | null;
  emergency_target_amount?: number | null;
  current_balance?: number | null;
}

export function isEmergencyReserveAccount(
  account?: Pick<Account, 'is_emergency_reserve'> | ReserveAccountLike | null
): boolean {
  return Boolean(account?.is_emergency_reserve);
}

export function splitOperationalAndReserveAccounts<T extends ReserveAccountLike>(
  accounts: T[]
): {
  operationalAccounts: T[];
  reserveAccounts: T[];
  operationalBalance: number;
  reserveBalance: number;
  reserveTarget: number;
  reserveProgressPct: number;
} {
  const operationalAccounts: T[] = [];
  const reserveAccounts: T[] = [];
  let operationalBalance = 0;
  let reserveBalance = 0;
  let reserveTarget = 0;

  for (const acc of accounts) {
    const balance = Number(acc.current_balance || 0);
    if (isEmergencyReserveAccount(acc)) {
      reserveAccounts.push(acc);
      reserveBalance += balance;
      reserveTarget += Math.max(0, Number(acc.emergency_target_amount || 0));
    } else {
      operationalAccounts.push(acc);
      operationalBalance += balance;
    }
  }

  const reserveProgressPct =
    reserveTarget > 0
      ? Math.min(100, Math.max(0, Math.round((reserveBalance / reserveTarget) * 100)))
      : 0;

  return {
    operationalAccounts,
    reserveAccounts,
    operationalBalance,
    reserveBalance,
    reserveTarget,
    reserveProgressPct,
  };
}

/**
 * Retorna um Set com os IDs das contas marcadas como Reserva de Emergência.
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

/**
 * Identifica se uma transação é um movimento interno isolado de uma conta de Reserva
 * (ex.: rendimento ou ajuste de saldo na própria reserva), devendo ser excluída dos
 * totais de Receitas/Despesas operacionais do mês.
 * Transferências entre contas já possuem type === 'transfer' e não entram em receitas/despesas.
 */
export function isTransferTransaction(
  tx: { type: string; notes?: string | null }
): boolean {
  if (tx.type === 'transfer') return true;
  return Boolean(tx.notes && tx.notes.includes(TRANSFER_TAG));
}

export function isIsolatedReserveTransaction(
  tx: { type: string; account_id?: string | null; notes?: string | null },
  reserveAccountIds: Set<string>
): boolean {
  if (isTransferTransaction(tx)) return true;
  if (reserveAccountIds.size === 0) return false;
  if (!tx.account_id) return false;
  return reserveAccountIds.has(tx.account_id);
}
