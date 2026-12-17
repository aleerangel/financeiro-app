-- Atualiza get_account_prior_balance para considerar todas as contas (livres, caixinhas e reserva de emergência)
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
        ), 0)
        + COALESCE((
            SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END)
              FROM public.transactions t
              JOIN public.accounts a ON a.id = t.account_id
             WHERE t.user_id = auth.uid()
               AND a.user_id = auth.uid()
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
