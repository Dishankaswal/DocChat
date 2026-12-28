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
# Failing is not enough: the failure must be the expected security
# assertion named in expected_assertion() below. A mutation that
# breaks the suite with an unrelated SQL error (a typo'd policy
# name, a missing function, ...) proves nothing about coverage, so
# it is reported as a failure here too. Adding a mutation file
# without an expected assertion also fails this script.
#
# The unmutated suite runs twice in a row on the same database
# before the mutations, and once more afterwards, proving the
# suite is repeatable and that every mutation rolled back.
#
# Scenarios (see each file for detail):
#   01 file_uploads select policy weakened to true
#      (original 24 December breakage 6)
#   02 chats update policy weakened to true
#   03 chat_files insert checking only the chat, not the file
#   04 document_chunks insert checking only user_id, not the file
#   05 storage.objects select checking only the bucket
#   06 session_registry readable by authenticated
#   07 match_document_chunks security definer, no ownership filter
#   08 restrictive active-session policy dropped from chats
#   09 anon granted execute on reserve_ai_request
#   10 RLS disabled on chat_messages and document_chunks
#      (original 24 December breakage 1)
#   11 chat_files and document_chunks insert policies allow anything
#      (original 24 December breakage 2)
#   12 chat_messages delete policy open to everyone
#      (original 24 December breakage 3)
#   13 storage.objects insert policy allows any folder
#      (original 24 December breakage 4)
#   14 anon granted execute on replace_chat_messages
#      (original 24 December breakage 5)
#   15 document_chunks insert policy alone allows anything
#      (isolates the document_chunks half of breakage 2)
#   16 RLS disabled on document_chunks alone
#      (isolates the document_chunks half of breakage 1)
#   17 avatars select policy checking only the bucket
#
# Run after bootstrap, setup SQL and all migrations, against a
# throwaway database. Never run against production: the mutations
# are transactional, but they deliberately weaken security policies
# for the length of each transaction. Connection comes from the
# standard libpq environment (PGHOST, PGPORT, PGUSER, PGDATABASE,
# PGPASSWORD), defaulting to the CI service values.
set -u
cd "$(dirname "$0")/../.." || exit 1

PSQL=(psql
  -h "${PGHOST:-localhost}"
  -p "${PGPORT:-5432}"
  -U "${PGUSER:-postgres}"
  -d "${PGDATABASE:-docchat_test}"
  -v ON_ERROR_STOP=1 -q)

# The exact rls_isolation.sql assertion each mutation must trip.
# Caller-scoped assertions start with the acting user's uuid, so
# they are matched without the prefix.
expected_assertion() {
  case "$(basename "$1")" in
    01_*) echo "file_uploads read isolation failed" ;;
    02_*) echo "anon updated chats" ;;
    03_*) echo "linked other file into own chat" ;;
    04_*) echo "inserted chunk against other file" ;;
    05_*) echo "storage.objects read isolation failed" ;;
    06_*) echo "can read session_registry" ;;
    07_*) echo "match unfiltered returned" ;;
    08_*) echo "unregistered session can read protected rows" ;;
    09_*) echo "anon/public can execute reserve_ai_request" ;;
    10_*) echo "chat_messages read isolation failed" ;;
    11_*) echo "linked other file into own chat" ;;
    12_*) echo "anon deleted chat_messages" ;;
    13_*) echo "uploaded into other storage folder" ;;
    14_*) echo "anon/public can execute replace_chat_messages" ;;
    15_*) echo "inserted chunk for other user" ;;
    16_*) echo "document_chunks read isolation failed" ;;
    17_*) echo "avatars read isolation failed" ;;
    *) echo "" ;;
  esac
}

run_unmutated() {
  echo "== unmutated rls_isolation.sql must pass ($1)"
  if ! "${PSQL[@]}" --single-transaction \
        -f supabase/tests/rls_isolation.sql >/dev/null; then
    echo "FAIL: unmutated rls_isolation.sql did not pass ($1)" >&2
    exit 1
  fi
  echo "ok: unmutated suite passes ($1)"
}

# Repeatability: the unmutated suite passes twice in a row on the
# same database (each run rolled back, so no state is left behind
# for the mutation runs or later CI steps).
run_unmutated "run 1 of 2"
run_unmutated "run 2 of 2"

failures=0
for mutation in supabase/tests/mutations/*.sql; do
  expected="$(expected_assertion "$mutation")"
  echo "== $mutation must fail with: $expected"
  if [ -z "$expected" ]; then
    echo "FAIL: no expected assertion mapped for $mutation" >&2
    failures=$((failures + 1))
    continue
  fi
  log="$(mktemp)"
  if "${PSQL[@]}" --single-transaction \
       -f "$mutation" \
       -f supabase/tests/rls_isolation.sql >"$log" 2>&1; then
    echo "FAIL: suite passed under $mutation (not covered)" >&2
    failures=$((failures + 1))
  elif grep -m1 -E 'ERROR:' "$log" | grep -qF "$expected"; then
    # Show the assertion that caught it, for the CI log.
    grep -m1 -E 'ERROR:' "$log" || true
    echo "ok: caught $mutation by expected assertion"
  else
    echo "FAIL: $mutation failed the suite, but not with the" >&2
    echo "expected assertion '$expected'. First error was:" >&2
    grep -m1 -E 'ERROR:' "$log" >&2 || cat "$log" >&2
    failures=$((failures + 1))
  fi
  rm -f "$log"
done

# The mutations were transactional: the suite still passes after.
run_unmutated "after mutations"

if [ "$failures" -ne 0 ]; then
  echo "FAIL: $failures mutation(s) not caught as expected" >&2
  exit 1
fi
echo "All mutation checks passed"
