-- Mutation 9: anon granted execute on reserve_ai_request. The
-- function also checks auth.uid(), so behaviour alone would not
-- catch this; the privilege-catalog check must.
-- rls_isolation.sql must fail its anon execute check.
grant execute on function
  public.reserve_ai_request(uuid, text, integer, integer, integer)
  to anon;
