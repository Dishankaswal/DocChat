#!/usr/bin/env bash
# Mutation checks for the RLS isolation suite.
#
# Each file in supabase/tests/mutations/ deliberately weakens one
# protection (a policy, a grant, or an RPC). This script applies the
# mutation and then runs rls_isolation.sql in the SAME transaction
# (psql --single-transaction): the suite must FAIL, and the error
# rolls the mutation back, so the database is left untouched. If
# the suite passes under a mutation, that protection is not actually
# covered and this script exits non-zero.
#
# Scenarios (see each file for detail):
#   01 file_uploads select policy weakened to true
#   02 chats update policy weakened to true
#   03 chat_files insert checking only the chat, not the file
#   04 document_chunks insert checking only user_id, not the file
#   05 storage.objects select checking only the bucket
#   06 session_registry readable by authenticated
#   07 match_document_chunks security definer, no ownership filter
#   08 restrictive active-session policy dropped from chats
#   09 anon granted execute on reserve_ai_request
#
# Run after bootstrap, setup SQL and all migrations, against a
# throwaway database. Connection comes from the standard libpq
# environment (PGHOST, PGPORT, PGUSER, PGDATABASE, PGPASSWORD),
# defaulting to the CI service values.
set -u
cd "$(dirname "$0")/../.." || exit 1

PSQL=(psql
  -h "${PGHOST:-localhost}"
  -p "${PGPORT:-5432}"
  -U "${PGUSER:-postgres}"
  -d "${PGDATABASE:-docchat_test}"
  -v ON_ERROR_STOP=1 -q)

# Sanity: the unmutated suite passes (rolled back, so no state is
# left behind for the mutation runs or later CI steps).
echo "== unmutated rls_isolation.sql must pass"
if ! "${PSQL[@]}" --single-transaction \
      -f supabase/tests/rls_isolation.sql >/dev/null; then
  echo "FAIL: unmutated rls_isolation.sql did not pass" >&2
  exit 1
fi
echo "ok: unmutated suite passes"

failures=0
for mutation in supabase/tests/mutations/*.sql; do
  echo "== $mutation must make rls_isolation.sql fail"
  log="$(mktemp)"
  if "${PSQL[@]}" --single-transaction \
       -f "$mutation" \
       -f supabase/tests/rls_isolation.sql >"$log" 2>&1; then
    echo "FAIL: suite passed under $mutation (not covered)" >&2
    failures=$((failures + 1))
  else
    # Show the assertion that caught it, for the CI log.
    grep -m1 -E 'ERROR:' "$log" || true
    echo "ok: caught $mutation"
  fi
  rm -f "$log"
done

# The mutations were transactional: the suite still passes after.
echo "== rls_isolation.sql must still pass after mutations"
if ! "${PSQL[@]}" --single-transaction \
      -f supabase/tests/rls_isolation.sql >/dev/null; then
  echo "FAIL: suite broken after mutation runs (rollback failed?)" >&2
  exit 1
fi

if [ "$failures" -ne 0 ]; then
  echo "FAIL: $failures mutation(s) not caught" >&2
  exit 1
fi
echo "All mutation checks passed"
