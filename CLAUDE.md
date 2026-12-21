# Project rules for Claude Code

## Keep the accounting notes current (owner's standing rule)
The owner is a developer, not an accountant. `docs/ACCOUNTING_INFO/` explains every tax / accounting idea used in the software (GST, ITC, RCM, TDS, TCS, place of supply, MSME, documents and books, glossary).

Whenever work touches tax, GST, TDS, RCM, ITC, TCS, MSME, place of supply, accounting documents or any accounting term:
1. Update the matching file in `docs/ACCOUNTING_INFO/` in the same PR (new topic = new file + row in its README).
2. Explain for a developer: what it is in everyday words, why a business cares, what the app does, then "Confirm with your CA".
3. Add a dated line to `docs/ACCOUNTING_INFO/CHANGELOG.md`.
4. Say honestly when a legal point comes from secondary sources and is unconfirmed.

Also: commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; never merge a PR unless the owner says so.

## CA questions (owner's standing rule)
Whenever a tax or accounting point is uncertain, assumed, or from a secondary source, add a row to `docs/ACCOUNTING_INFO/CA_QUESTIONS.md` (topic, question, what the app does now) in the same PR, instead of asking the owner piecemeal. When the owner brings an answer, record it there and fix the app and notes.
