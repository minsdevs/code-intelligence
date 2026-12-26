-- Reasoning effort and output cap are chosen by the user: provider APIs do not report them.
-- A separate table keeps the columns of user_ai_preferences identical to every older backup inventory.
create table user_ai_generation_settings (
    user_id bigint primary key references users (id) on delete cascade,
    -- null means the model's own default: the field is not sent.
    reasoning_effort text check (reasoning_effort in ('none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max')),
    max_output_tokens integer not null check (max_output_tokens between 256 and 128000)
);

-- From this version every new amount in ai_budget_gate, ai_request_ledger, ai_usage_evidence and the main
-- process journal is a token count. The *_micro_usd names stay because the journal and backups carry them.
-- Requests recorded in micro-USD keep their price_version and are never added to token totals.
-- A dollar limit must not be read as a token limit, so limits return to 0 (AI stays off) until the user sets them.
update ai_budget_gate
set daily_limit_micro_usd = 0,
    monthly_limit_micro_usd = 0,
    policy_revision = policy_revision + 1,
    policy_sha256 = encode(sha256(convert_to(concat_ws(E'\n', 'AI_BUDGET_POLICY_1', installation_id, owner_user_id,
        policy_revision + 1, 0, 0), 'UTF8')), 'hex'),
    reconciliation_required = true,
    updated_at = now();
