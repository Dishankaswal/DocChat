-- Mutation 14 (original 24 December breakage 5): anon granted
-- execute on replace_chat_messages. The function also checks chat
-- ownership against auth.uid(), so the behavioural anon call still
-- raises insufficient_privilege; the privilege-catalog check must
-- catch the grant itself.
-- rls_isolation.sql must fail its anon execute check.
grant execute on function
  public.replace_chat_messages(uuid, jsonb)
  to anon;
