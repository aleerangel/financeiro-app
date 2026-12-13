-- Sistema de Caixinhas, Separação de Saídas e Metas de Recebimento

-- 1. Papel da conta (operational, pocket_bills, pocket_goal, emergency_reserve)
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS account_role TEXT NOT NULL DEFAULT 'operational';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_account_role_check'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_account_role_check
      CHECK (account_role IN ('operational', 'pocket_bills', 'pocket_goal', 'emergency_reserve'));
  END IF;
END $$;

UPDATE public.accounts
   SET account_role = 'emergency_reserve'
 WHERE COALESCE(is_emergency_reserve, FALSE) = TRUE
   AND account_role = 'operational';

CREATE INDEX IF NOT EXISTS idx_accounts_user_role
  ON public.accounts (user_id, account_role);

-- 2. Vínculo de saída pendente com caixinha onde o dinheiro já foi separado
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS reserved_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_reserved_account
  ON public.transactions (user_id, reserved_account_id)
  WHERE reserved_account_id IS NOT NULL;

-- 3. Metas de separação automática em recorrências de receita
ALTER TABLE public.recurrences
  ADD COLUMN IF NOT EXISTS allocation_rules JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 4. Atualiza get_account_prior_balance para considerar apenas contas operacionais (fora de caixinhas e reserva)
CREATE OR REPLACE FUNCTION public.get_account_prior_balance(p_before DATE)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT
        COALESCE((
            SELECT SUM(a.initial_balance)
              FROM public.accounts a
             WHERE a.user_id = auth.uid()
               AND COALESCE(a.is_emergency_reserve, FALSE) = FALSE
               AND COALESCE(a.account_role, 'operational') = 'operational'
        ), 0)
        + COALESCE((
            SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END)
              FROM public.transactions t
              JOIN public.accounts a ON a.id = t.account_id
             WHERE t.user_id = auth.uid()
               AND a.user_id = auth.uid()
               AND COALESCE(a.is_emergency_reserve, FALSE) = FALSE
               AND COALESCE(a.account_role, 'operational') = 'operational'
               AND t.is_paid = TRUE
               AND t.account_id IS NOT NULL
               AND t.type IN ('income', 'expense')
               AND COALESCE(
                   (t.paid_at AT TIME ZONE 'America/Sao_Paulo')::date,
                   t.due_date,
                   t.transaction_date
               ) < p_before
        ), 0);
$$;
