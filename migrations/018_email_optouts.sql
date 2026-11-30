-- People who asked the baker (by phone, WhatsApp, in person) to stop getting
-- emails. The owner's panel adds them: they leave the list and every
-- automatic email (bake open, last call, campaigns, follow-ups, invite gifts)
-- skips them. Emails about an order they place themselves still go out. A new
-- sign-up of their own (confirming the list, ticking it at checkout) lifts it.
-- Backwards compatible: the previous deployment never reads this table.
CREATE TABLE IF NOT EXISTS email_optouts (
 email text PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now()
);
