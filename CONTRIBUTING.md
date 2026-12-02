# Contributing to OM3GA HUB

Thanks for helping improve OM3GA HUB for Even Realities G2 glasses!

## Before Opening a Pull Request

1. **Run frontend typecheck and production build:**
```bash
cd frontend
bun run typecheck
bun run build
```
2. **Run backend typecheck (if backend files changed):**
```bash
cd backend
bun run typecheck
```
3. **Never commit secrets or personal data:**
   - Keep API keys, SSH hosts, Tailscale IPs, and personal phone numbers/names strictly inside `.env` files (gitignored).
   - Do not commit `.ehpk` binaries, `.bak` backups, or local `.logs/` captures.
4. **Test UI changes on G2 hardware or the simulator:**
   - Use `frontend/dev-sim.sh` to verify 576x288 layout, line wrapping, and ring/temple navigation.
5. **Keep commits focused:** Use clear imperative commit messages (`feat: ...`, `fix: ...`, `docs: ...`).
