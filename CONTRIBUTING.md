# Contributing to `loona-mcp`

Contributions to reverse-engineering the **KEYi Tech Loona (`KY004`)** petbot and expanding the `loona-mcp` control stack are welcome!

## Development Setup

```powershell
# 1. Sync Python environment (Python 3.12+, uv)
uv sync --extra dev

# 2. Install frontend dependencies
Set-Location webapp
npm install
```

## Fleet Standards & Quality Gates

1. **Ruff 0.16.x Lint & Format:**
   ```powershell
   uv run ruff check src tests
   uv run ruff format --check src tests
   ```
2. **Pytest Suite:**
   ```powershell
   uv run pytest tests/ -q
   ```
3. **PowerShell 5.1 Compatibility (`POWERSHELL_51_STANDARD.md`):**
   All `.ps1` scripts and `justfile` recipes must pass the real Windows PowerShell 5.1 parser gate:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/Test-Ps51Parse.ps1 -Path .
   ```
4. **Webapp Typecheck & Biome Lint:**
   ```powershell
   Set-Location webapp
   npm run check
   npm run biome:ci
   ```

## Submitting Protocol Findings

- Document new `0xFF .. 0x7F` opcodes discovered on ports `13579`, `24680`, or `49152` in [docs/WIFI_PROTOCOL.md](docs/WIFI_PROTOCOL.md).
- Never commit extracted proprietary `.apk` binaries, private mTLS keys (`.pem` / `.key` / `.p12`), or `.env` files to git (keep them in gitignored `assets/apk/`, `assets/certs/`, or `data/`).
