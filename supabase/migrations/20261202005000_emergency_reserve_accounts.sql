-- Adiciona suporte à Reserva de Emergência isolada na tabela accounts
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS is_emergency_reserve BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS emergency_target_amount NUMERIC(12, 2);

CREATE INDEX IF NOT EXISTS idx_accounts_user_emergency_reserve
  ON public.accounts (user_id, is_emergency_reserve);

-- Atualiza get_account_prior_balance para ignorar contas de Reserva de Emergência
-- na curva de evolução de saldo disponível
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
        ), 0)
        + COALESCE((
            SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END)
              FROM public.transactions t
              JOIN public.accounts a ON a.id = t.account_id
             WHERE t.user_id = auth.uid()
               AND a.user_id = auth.uid()
               AND COALESCE(a.is_emergency_reserve, FALSE) = FALSE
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
