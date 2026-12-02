import { describe, it, expect } from 'vitest';
import {
  isEmergencyReserveAccount,
  splitOperationalAndReserveAccounts,
  getReserveAccountIdSet,
  isIsolatedReserveTransaction,
} from './account-reserve-utils';

describe('account-reserve-utils', () => {
  const accounts = [
    { id: 'acc-1', current_balance: 2500, is_emergency_reserve: false, emergency_target_amount: null },
    { id: 'acc-2', current_balance: 500, is_emergency_reserve: undefined, emergency_target_amount: null },
    { id: 'res-1', current_balance: 12000, is_emergency_reserve: true, emergency_target_amount: 20000 },
  ];

  it('identifica contas de reserva de emergência corretamente', () => {
    expect(isEmergencyReserveAccount(accounts[0])).toBe(false);
    expect(isEmergencyReserveAccount(accounts[1])).toBe(false);
    expect(isEmergencyReserveAccount(accounts[2])).toBe(true);
    expect(isEmergencyReserveAccount(null)).toBe(false);
  });

  it('separa contas operacionais e de reserva e soma saldos isolados', () => {
    const result = splitOperationalAndReserveAccounts(accounts);

    expect(result.operationalAccounts).toHaveLength(2);
    expect(result.reserveAccounts).toHaveLength(1);
    expect(result.operationalBalance).toBe(3000);
    expect(result.reserveBalance).toBe(12000);
    expect(result.reserveTarget).toBe(20000);
    expect(result.reserveProgressPct).toBe(60);
  });

  it('identifica transações internas da reserva e transferências para isolamento de receitas/despesas', () => {
    const reserveIds = getReserveAccountIdSet(accounts);

    expect(isIsolatedReserveTransaction({ type: 'income', account_id: 'res-1', notes: null }, reserveIds)).toBe(true);
    expect(isIsolatedReserveTransaction({ type: 'expense', account_id: 'res-1', notes: null }, reserveIds)).toBe(true);
    expect(isIsolatedReserveTransaction({ type: 'transfer', account_id: 'res-1', notes: null }, reserveIds)).toBe(true);
    expect(
      isIsolatedReserveTransaction(
        { type: 'expense', account_id: 'acc-1', notes: '[Transferência] Aporte Reserva' },
        reserveIds
      )
    ).toBe(true);
    expect(isIsolatedReserveTransaction({ type: 'income', account_id: 'acc-1', notes: null }, reserveIds)).toBe(false);
  });
});
