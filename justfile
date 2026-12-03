set shell := ["pwsh", "-NoProfile", "-Command"]

setup:
    pwsh -NoProfile -File scripts/setup.ps1

test:
    node --test test/*.test.mjs

integration:
    node test/integration.mjs

demo:
    node src/cli.mjs watch demo.local.json
