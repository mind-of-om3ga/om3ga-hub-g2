# OM3GA HUB — Beta Invite Codes Cheat Sheet (Repo-Om3ga)

Run these on Repo-Om3ga inside the hosted backend/ directory.

1. Load environment (run once per SSH session):

    set -a && source /etc/om3ga-hub/env && set +a

2. Mint a code for family or friends (prints a ready-to-text message):

    bun run src/invites.ts mint "Mom"

3. Mint a time-limited code for the Even Realities reviewer:

    bun run src/invites.ts mint "Even Reviewer" --code OM3GA-REVIEW --days 14

4. List all invite codes, status, and bound Even accounts:

    bun run src/invites.ts list

5. Revoke a code (immediately disables both the code and its tenant):

    bun run src/invites.ts revoke OM3GA-XXXXXX
