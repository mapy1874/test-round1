---
name: DealFlow product priorities
description: User-stated product priorities and the boundary between a working preview and a public launch.
---

DealFlow is a multi-tenant CRM for sales companies. The user explicitly said
"Tenant isolation is the top priority" and asked for production standard for a
public launch, not just a visual mockup.

**Why:** Cross-company CRM exposure is the primary product risk. Working screens
alone do not satisfy the launch request.

**How to apply:** Preserve real server and database isolation. Never describe
the product as ready for public launch until email delivery, separate production
configuration, backups/restore, privacy retention and monitoring are verified.
