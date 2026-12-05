-- 009_wallet_enum.sql — must be applied (and committed) BEFORE 010_wallet_v2.sql:
-- a new enum value cannot be used in the transaction that adds it.
-- 'expiry' = negative ledger entry for the unused remainder of an expired cashback/referral credit.
alter type public.wallet_entry_kind add value if not exists 'expiry';
