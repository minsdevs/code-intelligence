'use strict';

// A restore must not change a database that something else is using. Two kinds of session are not
// such use, and PostgreSQL's own RENAME and DROP DATABASE treat them the same way:
// - an autovacuum worker, which PostgreSQL starts by itself and which changes no product row;
// - a client that has already finished, whose server process needs a moment to exit.
// So this waits for a bounded time, and then refuses. It never ends a session.
const SESSION_WAIT_SECONDS = 5;

// PL/pgSQL. `database` selects rows of pg_stat_activity; both arguments are fixed text or a checked OID.
function refuseOtherSessions(database, message) {
  return `declare session_deadline timestamptz := pg_catalog.clock_timestamp()+interval '${SESSION_WAIT_SECONDS} seconds';
    begin
      loop
        perform pg_catalog.pg_stat_clear_snapshot();
        exit when not exists(select 1 from pg_catalog.pg_stat_activity where ${database}
          and pid<>pg_catalog.pg_backend_pid() and backend_type is distinct from 'autovacuum worker');
        if pg_catalog.clock_timestamp()>=session_deadline then raise exception '${message}'; end if;
        perform pg_catalog.pg_sleep(0.05);
      end loop;
    end;`;
}

module.exports = Object.freeze({ refuseOtherSessions, SESSION_WAIT_SECONDS });
