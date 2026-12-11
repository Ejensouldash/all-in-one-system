# GMP Staff Dropdown Standardization, Identity Signature Backfill & Maintenance Record Cleanup

*   **Author:** Ejensouldash
*   **Branch:** `gmp_user_access_cleanup`
*   **Target:** `itsm-super-app` (GMP Maintenance & Quality Module)
*   **Status:** Approved Baseline — Zero Blockers Post Re-Audit
*   **Date:** 2026-12-11
*   **Review Baseline:** Resolved all `B1–B5`, `M1–M4`, `N1`, and re-audit verification items.

--------------------------------------------------------------------------------

## 1. Overview & Heilmeier Summary

### Objectives (Plain Language)
Operators logging daily and periodic plant-hygiene and equipment-check forms currently type names into free-text fields and share mismatched login accounts, while nearly three hundred completed checklists sit unverified in the database. This project replaces typed operator names with a fixed 22-person dropdown, locks stored profile signatures so an operator cannot accidentally stamp someone else's signature, backfills missing verifier sign-offs using permanent cloud image snapshots, fixes mislabeled November morning/evening equipment shifts, and repairs broken signature images in printable PDF slips.

### Technical Scope
1. **Identity & Signature Unification (Part A)**: Extract a valid hand-drawn PNG signature from `Shafiq Production` (`shafiq@bubbleso2.com`), upload it under `NORFAZMI SHAFIQ BIN FADUL ZAMDI` (`syafiq@bubbleso2.com`) using immutable versioned Cloudflare R2 keys, disable the duplicate `shafiq@bubbleso2.com` account in-place, enforce immutable `?v=` signature storage across all future profile uploads, and execute a segregated one-time verification backfill across `284` unverified checklists spanning `PMIR`, `PMR`, `MR`, `FBSR`, and `LIR`.
2. **Record Attribution & Shift Remediation (Part B)**: Remediate all `389` `SGMP/07/WMDR` (`MaintenanceWasteManagement`) records to checker `"Shafiq"` and verifier `"Firdaus"`; normalize `78` `"SYAFIQ"` rows and verify `273` unverified rows under `"Firdaus"` in `SGMP/11/MER` (`MaintenanceMonitoringEquipment`); and shift `13` mislogged November 2026 `LINE 1 (800ML)` `AM`-only entries (`Nov 2–5, 9–10, 12–14, 16–19`, logged as `07:05–07:30 AM` for evening shift) to `shift = "PM"` and `"PM"` meridiem while leaving the `9` dates containing both shifts untouched.
3. **Shared 22-Name Dropdown, Security Hardening & PDF Hydration (Part C)**: Replace free-text operator inputs across `30` GMP form components (`+ fuv/types.ts`) and real editable fields in `MaintenanceSummaryClient.tsx` with `<GmpStaffSelect>` defaulting to `"-- Pilih Nama --"`, couple `SignaturePadClient` auto-loading to logged-in identity, add server-side action auth/allowlists + `/api/users/[id]/signature` access checks, disambiguate daily report initials across all `22` names, and fix `/api/...` signature rendering in `3` `jsPDF` verification slip generators.

### Heilmeier Evaluation
*   **State of the Art & Limits Today**: Free-text inputs accept misspelled/inconsistent names (`"SYAFIQ"`, `"Shafiq "`, `"shafiq"`), `SignaturePadClient` unconditionally auto-loads the logged-in user's signature even when recording another worker's check, `uploadSignatureToR2()` overwrites mutable R2 keys (`?t=`), `27/30` GMP form server actions lack session/module auth checks, `updateMaintenanceRecord` writes unvalidated client payloads, and `jsPDF` slip exports pass raw `/api/...` URLs directly into `doc.addImage()`.
*   **Why This Approach Works**: Centralizing roster constants, alias matching, dropdown rendering, form-event bridging, PDF image conversion, and server-action auth/validation prevents per-form drift while keeping database schemas intact (no Prisma migrations required).
*   **Impact**: Clean audit traceability across `673+` historical compliance rows and all future daily/periodic submissions without breaking existing PDF/report exports or legacy record editing.
*   **Cost & Timeline**: Zero added infrastructure cost (`<= 6` R2 PNG objects added in Cloudflare R2 free/existing bucket; single codebase + one-time backfill script). Delivery requires one focused Track A implementation/verification cycle and one supervised Track B maintenance run.
*   **Principal Risks**: Partial state during Track B R2/DB writes, active JWT sessions lingering on the tombstoned duplicate login, client draft/reset races masking unselected dropdowns, and breaking single-line `UVMachine` edits if nullable fields are marked mandatory. Section 8 defines explicit mitigations and rollback procedures for each.

--------------------------------------------------------------------------------

## 2. Domain Glossary & Naming Conventions

| Term / Code | Meaning & Usage Context |
| :--- | :--- |
| **SGMP** | Standardized Good Manufacturing Practice Quality & Maintenance form series in BubblesO2 (`src/app/forms/maintenance/`). |
| **SGMP/02/LIR** | Lighting Inspection Record (`MaintenanceLighting`, `LightingForm.tsx`). |
| **SGMP/03/PMIR** | Preventive Maintenance Inspection Record (`MaintenancePreventiveInspection`, `PMIRForm.tsx`). |
| **SGMP/03/PMR** | Preventive Maintenance Record (`MaintenancePreventiveRecord`, `PMRForm.tsx`). |
| **SGMP/04/MR** | Maintenance Equipment Record (`MaintenanceEquipmentRecord`, `MaintenanceRecordForm.tsx`) tracking daily shift slots: `800M` (`800ML Morning`), `800N` (`800ML Night`), `425M` (`425ML Morning`), `425N` (`425ML Night`). |
| **SGMP/05 (Matrix Reports)** | Dynamic daily compliance grid route `src/app/forms/maintenance/reports/[formType]/page.tsx` covering daily checklists (`cleaning`, `lighting`, `waste-management`, `waste-disposal`, `food-handler`, `pcdm`, `ftdm`, etc.), displaying 2–3 letter operator initials per date cell. |
| **SGMP/07/WMDR** | Waste Management & Disposal Record (`MaintenanceWasteManagement`, `WasteManagementForm.tsx`) tracking daily recycling/disposal counts on production lines. |
| **SGMP/11/MER** | Monitoring of Equipment Records (`MaintenanceMonitoringEquipment`, `MERForm.tsx`) inspecting 13 production machines across `LINE 1 (800ML)` / `LINE 2` and `AM` / `PM` shifts. |
| **SGMP/19/FBSR** | Filtration Backwash & Sanitization Record (`MaintenanceFiltrationBackwash`, `FBSRForm.tsx`). |
| **Other In-Scope GMP Codes** | `cleaning` (Cleaning Inspection), `dqip` (Daily Quality Inspection Process), `finished-goods` (Finished Goods Inspection), `food-handler` (Food Handler Hygiene), `fpir` (Finished Product Inspection Record), `ftdm` (Fly Trap Daily Monitoring), `fuv` (Filtration & UV CCP Process Control), `ivvi` (Incoming Vehicle Visual Inspection), `lfcr` (Lighting Fixture Check Record), `mgb`/`mgl` (Glass Breakage / Log), `mpb`/`mpl` (Plastic Breakage / Log), `mwb`/`mwl` (Wood Breakage / Log), `pcdm` (Pest Control Daily Monitoring), `qcdr` (Quality Control Daily Record), `sef` (Sanitation & Equipment Form), `uv-machine-3-in-1` (3-in-1 UV Machine Checklist), `waste-disposal` (Daily Waste Disposal), `water-quality-ro` (Reverse Osmosis Water Quality), `well-flowrate` (Well Water Flowrate), `wqtr` (Water Quality Test Record). |
| **Excluded External/Special Codes** | `chemical-control` (`ChemicalControlForm`), `pcs` (`Pest Control Service`, external vendor), `vchif` (`Vehicle Hygiene Inspection Form`, security & driver), `retention-sample` (`RetentionSampleForm`), `product-recall` (`ProductRecallForm`), `pallet-transfer` (`PalletTransferForm`). |
| **PIC / Line Fields** | "Person In Charge" (`picName` on Water Quality RO & Well Flowrate; `line1Pic` / `line2Pic` on 3-in-1 UV Machine). |
| **`Shafiq` vs. `Syafiq` Accounts** | **Physical Person 1**: `NORFAZMI SHAFIQ BIN FADUL ZAMDI` (`syafiq@bubbleso2.com`, Unit: `Maintenance`) and legacy duplicate login `Shafiq Production` (`shafiq@bubbleso2.com`, Role: `SUPERVISOR`) are the same operator, mapped in the dropdown to **`"Shafiq"`**. Any unrelated account such as **`"Syafiq Maintenance"`** is a different individual and must NOT match `"Shafiq"`. |
| **`Firdaus` Role** | QA/Management verifier (`firdaus@bubbleso2.com`) who verifies records checked by `Shafiq` and `SGMP/11/MER` overnight entries so checker and verifier never collapse into one person. |
| **Checker vs. Verifier Naming Convention** | Historical operator/checker fields normalize to short dropdown roster names (`"Shafiq"`), whereas historical `verifiedBy` columns stamp full account identity (`"NORFAZMI SHAFIQ BIN FADUL ZAMDI"` for non-Syafiq checks; `"Firdaus"` for Syafiq checks), preserving segregation and matching existing `MER`/`PMIR` report headers. |
| **Bilingual UI Labels** | GMP checklists mix English headers with Malay operational prompts (`-- Pilih Nama --` unassigned dropdown default; `(Rekod Lama)` tag marking legacy historical operator names outside the 22-name list). |
| **November `MER` `AM -> PM` Cause** | On `13` dates in November 2026 (`Nov 2–5, 9–10, 12–14, 16–19`), `LINE 1 (800ML)` night-shift inspections taken around 7:05–7:30 PM were mistakenly submitted under `shift = "AM"` with `"07:05–07:30 AM"` timestamps. Nine other dates (`Nov 20, 21, 23–28, 30`) hold valid separate `AM` and `PM` rows constrained by `@@unique([date, line, shift])` and must remain untouched. |

--------------------------------------------------------------------------------

## 3. The Problem

1. **Duplicate Syafiq Identity & Unverified Historical Backlog**: `Shafiq Production` (`shafiq@bubbleso2.com`) owns hand-drawn signatures on live records while `NORFAZMI SHAFIQ BIN FADUL ZAMDI` (`syafiq@bubbleso2.com`) holds edit/summary access with `signatureUrl: null`. Meanwhile `284` checklists (`PMIR`, `PMR`, `MR`, `FBSR`, `LIR`) remain unverified, `389` `SGMP/07/WMDR` entries carry incorrect checkers/verifiers, `78` `"SYAFIQ"` `MER` rows need normalization, `273` new `MER` rows lack `"Firdaus"` verification, and `13` November `LINE 1 (800ML)` evening entries sit on `shift = "AM"`.
2. **Unconstrained Operator Inputs & Cross-Signing Risk**: All `30` target GMP forms pre-fill editable free-text inputs with logged-in `userName` (except static `{userName}` on `IVVIForm`), and `SignaturePadClient` auto-loads the active session's R2 profile signature even when an operator logs an entry on another worker's behalf.
3. **Mutable Signature Storage, Auth Gaps & Broken PDFs**: `uploadSignatureToR2()` overwrites mutable `signatures/<userId>.png` blobs (`?t=`), `27/30` GMP actions omit server auth checks, `updateMaintenanceRecord` omits field allowlists, `formatInitial()` collides 6 `S*` names into `"S"`, and `3` `jsPDF` verification slips pass `/api/...` strings directly to `doc.addImage()`.

--------------------------------------------------------------------------------

## 4. Goals & Non-Goals

### Goals
*   Unify `syafiq@bubbleso2.com` and `shafiq@bubbleso2.com` onto `syafiq@bubbleso2.com` using immutable versioned R2 PNG signatures (`?v=`) across both historical backfill and all future profile uploads, while invalidating `shafiq@bubbleso2.com` logins, active JWTs, and password resets.
*   Execute an atomic, snapshot-backed Track B backfill across `User + 7 GMP tables` (`WMDR`, `MER`, `PMIR`, `PMR`, `MR`, `FBSR`, `LIR`) respecting checker/verifier segregation and the `13` November `LINE 1 (800ML)` `AM -> PM` dates.
*   Deploy shared `src/lib/gmpStaff.ts` and `<GmpStaffSelect>` defaulting to `"-- Pilih Nama --"` (`""`) across all `30` in-scope GMP form components (`+ fuv/types.ts`) and all matching editable fields in `MaintenanceSummaryClient.tsx`.
*   Enforce identity-coupled signature auto-load (`SignaturePadClient`), server-side action auth + field allowlists + profile-signature signer verification, disambiguated 22-staff report initials, and base64-hydrated signature rendering in the `3` `jsPDF` slip generators.

### Non-Goals
*   Converting excluded fields: `ChemicalControlForm` (`takenBy`/`returnBy`), `PCSForm` (`servicedBy`), `VCHIFForm` (`inspectorName`/`driverName`), `FoodHandlerForm.employeeName`, `LFCRForm.supervisedBy`, `RetentionSampleForm.preparedByName`, `ProductRecallForm`, `src/app/forms/maintenance/pallet-transfer/new/PalletTransferForm.tsx`, optional `verifiedBy` text fields, or adding unconfigured `picName` / 4-shift `MR` slot fields (`checkedBy800M`/`800N`/`425M`/`425N`) into `MaintenanceSummaryClient.tsx`.
*   Modifying November `SGMP/11/MER` dates that already hold valid `PM` records (`Nov 20, 21, 23–28, 30`).
*   Building a database CRUD UI for managing the 22-person roster or modifying Prisma table schemas (`prisma migrate`).

--------------------------------------------------------------------------------

## 5. Critical User Journeys (CUJs)

1. **New Compliance Entry (Unassigned Default & Self-Sign)**: Operator opens any of the `30` GMP forms -> dropdown displays `"-- Pilih Nama --"` and signature pad starts blank -> submitting without selecting a name is blocked cleanly -> selecting `"Shafiq"` while signed in as `syafiq@bubbleso2.com` reveals/loads Syafiq's profile signature -> server validates access, roster name, and signature ownership before saving.
2. **Entry on Behalf of a Colleague**: Operator signed in as `"Shafiq"` selects `"Taufik"` -> `SignaturePadClient` disables profile auto-load (clearing any previously auto-loaded signature), forcing a fresh manual stroke on the canvas before server submission succeeds.
3. **Editing Historical Records & Summary Records**: Supervisor opens an older record containing a legacy name (e.g., `"alif Production"`) via edit mode (`MER`, `FUV`, `MaintenanceRecord`, `UVMachine`) or `MaintenanceSummaryClient` -> `<GmpStaffSelect>` preserves `(Rekod Lama)` as a valid fallback option; editing `UVMachine` single-line records leaves inactive optional line PICs untouched; `updateMaintenanceRecord` rejects forged un-editable fields (`verifiedBy`, `isLocked`).
4. **Printable Slips & Matrix Reports**: Opening November `SGMP/11/MER` (`LINE 1 (800ML)`, `PM`) displays the `13` shifted entries with `PM` inspection times; daily report matrices display distinct initials across all `22` names (`SFQ`, `SYB`, `SYZ`, `SYM`, `SFK`, `SHZ`, etc.); PDF slip downloads for UV Machine, Well Flowrate, and Water Quality RO render actual PNG signatures.

--------------------------------------------------------------------------------

## 6. Technical Plan (Architecture)

```mermaid
flowchart LR
  S["Static Roster + Helpers<br/>(src/lib/gmpStaff.ts)"] --> UI["GmpStaffSelect<br/>(src/components/ui/GmpStaffSelect.tsx)"]
  S --> ACT["GMP Server Actions &<br/>Maintenance Summary Whitelist"]
  S --> RPT["Matrix Initials<br/>(reports/[formType]/page.tsx)"]
  UI -->|"10 Uncontrolled FormData Forms"| BR["Native Form Bridge<br/>(change / form.reset + useMaintenanceDraft)"]
  UI -->|"20 Controlled React / Button Forms"| SIG["SignaturePadClient<br/>(autoLoadSaved + separated profile state)"]
  BR --> SIG
  SIG -->|"POST/Save Profile"| UP["uploadSignatureToR2<br/>(Always ?v= Immutable Keys)"]
  UP --> R2[("Cloudflare R2 + Route<br/>/api/users/[id]/signature")]
  R2 --> PDF["Shared getBase64Image<br/>(3 jsPDF Verification Slips)"]
```

1. **Unified Identity, Dropdown & Signature Bridge**:
   *   `src/lib/gmpStaff.ts` acts as the single authoritative module exporting the `22`-name roster, complete `22`-code initials map (preserving existing single-word legacy initials `"AYU"`, `"FASIHA"`, `"ISKANDAR"`), strict session-to-roster matcher `isSelectedStaffCurrentUser` (explicitly isolating `"Syafiq Maintenance"` from `"Shafiq"`), and `isAllowedGmpStaffName`.
   *   `src/components/ui/GmpStaffSelect.tsx` renders controlled or uncontrolled `<select>` inputs defaulting to `"-- Pilih Nama --"` with conditional `(Rekod Lama)` support when passed a DB-backed `legacyValue`.
   *   To avoid duplicating React state across `10` uncontrolled `FormData` forms, `useMaintenanceDraft.ts` dispatches a bubbling native `change` event when applying saved drafts, and `SignaturePadClient` accepts optional form-binding props (`watchFieldName`, `currentUserName`) so it reads the parent `<form>`'s `<select>` natively on `change` and clears itself on `form.reset` without extra state in those `10` form files.
   *   Inside `SignaturePadClient.tsx`, persisted record URLs (`savedSignatureUrl`) are tracked separately from fetched logged-in profile URLs so editing an existing record preserves record signatures cleanly while toggling `autoLoadSaved` only clears auto-loaded profile state.
2. **Always-Immutable R2 Signatures & Authorized API Route**:
   *   `uploadSignatureToR2()` always writes versioned object keys (`?v=`) in R2 so both historical backfill and every future `saveUserSignature()` upload produce immutable URLs; `removeUserSignature()` nulls only `User.signatureUrl` in PostgreSQL so previously stamped records continue rendering.
   *   `GET /api/users/[id]/signature` enforces caller authorization (self or GMP/Superadmin module access), resolves `?v=` directly from R2 even if `User.signatureUrl` is later cleared, and keeps legacy unversioned keys solely as backward-compatible read fallbacks when `?v=` is absent.
3. **Server-Side Auth, Field Whitelists & PDF Slip Consolidation**:
   *   A shared server guard (`requireGmpFormActionAccess`) in `src/lib/access.ts` verifies active authenticated GMP users (blocking `!DISABLED_` tombstone records in auth callbacks, access lookups, and password resets). Target GMP actions enforce trimmed inputs, signature presence, roster membership (`isAllowedGmpStaffName` seeded from DB on edits), and ownership verification whenever a `/api/users/.../signature` profile URL is submitted.
   *   `updateMaintenanceRecord` in `src/app/actions/maintenance-summary.ts` replaces unvalidated client object writes with per-model writable field allowlists and DB pre-reads.
   *   All three `jsPDF` signature slip modules replace duplicated local `getBase64Image` functions with one shared browser helper supporting `data:` pass-through and same-origin `fetch` credentials before `doc.addImage()`.
4. **Deterministic Track B Backfill (`User + 7 GMP Tables`)**:
   *   Backfill snapshots PostgreSQL rows and R2 objects to a backup JSON before any R2/DB mutation, uploads deterministic content-addressed PNG snapshots once, executes all database mutations plus detailed per-record `AuditLog` diffs inside one atomic PostgreSQL transaction, and rotates `AUTH_SESSION_VERSION` afterward to expire any pre-existing sessions for `shafiq@bubbleso2.com`.

--------------------------------------------------------------------------------

## 7. Alternatives Considered

| Decision Area | Chosen Approach | Rejected Alternative | Why Rejected & Accepted Trade-off |
| :--- | :--- | :--- | :--- |
| **Staff Roster Storage** | Static TypeScript module (`src/lib/gmpStaff.ts`) paired with `<GmpStaffSelect>` and legacy fallback `<option>` on edits. | New `GmpStaff` Prisma table, schema migration, and admin CRUD page. | Roster changes infrequently and shipping without DB schema migrations avoids downtime; moving the source array behind `gmpStaff.ts` later requires no UI rewrite. |
| **Uncontrolled Form Integration** | Native `change` / `form.reset` bridge inside `SignaturePadClient` + 1-line event dispatch in `applyFormValues`. | Add local `selectedStaff` state, custom `apply` callbacks, and manual resets to all `10` uncontrolled forms. | Per-form React state duplicates boilerplate across `10` forms and breaks their `useMaintenanceFormElementDraft` abstraction. |
| **R2 Signature Versioning** | Always write versioned `?v=` R2 keys across `uploadSignatureToR2()` (`saveUserSignature()` + Track B), preserving R2 objects on `removeUserSignature()`. | Keep `?t=` mutable overwrites on active profiles and apply `?v=` only in Track B. | Leaving active profiles mutable causes future profile updates or deletions to retroactively mutate or `404` compliance records signed with profile auto-load. |
| **Canvas Anti-Spoofing** | Identity-coupled `autoLoadSaved` + server verification that any `/api/users/<uid>/signature` submission matches `checkedBy`. | Auto-stamp any selected colleague's R2 signature from dropdown selection. | Letting any session silently attach another employee's R2 signature without handwritten confirmation compromises GMP audit integrity. |
| **Verification Segregation (`284` Pending Rows)** | Segregated dual control: `138` non-Syafiq rows verified by `"NORFAZMI SHAFIQ BIN FADUL ZAMDI"`; `146` Syafiq-checked rows verified by `"Firdaus"`. | Bulk-assign Syafiq as `verifiedBy` across all `284` unverified rows. | Self-verification of `146` Syafiq-checked rows violates GMP segregation of duties. |
| **Nov 2026 `SGMP/11/MER` Correction** | Convert only the `13` `AM`-only dates (`Nov 2–5, 9–10, 12–14, 16–19`) to `PM` and rewrite `"07:05–07:30 AM"` to `"PM"`. | Bulk-update all `22` November `LINE 1 (800ML)` `AM` rows to `PM`. | `9` dates (`Nov 20, 21, 23–28, 30`) already hold legitimate `PM` records enforced by `@@unique([date, line, shift])`. |

--------------------------------------------------------------------------------

## 8. Risks & Mitigations (Including Rollback Plan)

| Risk / Failure Mode | Severity | Mitigation |
| :--- | :--- | :--- |
| **Track B partial failure between R2 writes and DB commit** | High | Step 1 backs up PostgreSQL rows + Firdaus's R2 blob to JSON *before* writing new objects. Deterministic SHA-256 keys never overwrite historical objects, and all DB updates + `AuditLog` run in one `prisma.$transaction(..., { timeout: 60000 })` that rolls back automatically on error. |
| **Stale JWT cookies / 300s cache on tombstoned `shafiq@bubbleso2.com`** | High | Reject `password.startsWith("!DISABLED_")` in `authorize()`, `getAccessInfo()`, and `resetUserPassword()`; update `AUTH_SESSION_VERSION` immediately post-backfill to invalidate all active JWT cookies. |
| **Summary edit breaks single-line `UVMachine` records** | Medium | Treat nullable `line1Pic` / `line2Pic` as conditionally required only when non-empty on submit or corresponding line fields exist; preserve `existingLegacyValue` DB check. |
| **Canvas state cleared or locked on `MER`/`UVMachine`/`FUV` edit** | Medium | Separate persisted `savedSignatureUrl` from fetched profile signature inside `SignaturePadClient`; isolate `UVMachine` `existingLine1Signature`/`existingLine2Signature` from live draw state; use draft-restore ref priority on `FUVForm`. |
| **PDF slip image failure when `?v=` endpoint returns transient error** | Low | Shared `getBase64Image()` wraps fetches cleanly, returns `null` without throwing, and leaves `[Digital Signature Recorded]` fallback visible inside slip boxes. |

### Rollback Procedure
*   **Application Rollback (Track A)**: Revert the Track A commit(s). No Prisma schema migrations occur; newly saved `?v=` URLs resolve on existing R2 objects if `?v=` fallback stays live or can be re-deployed independently.
*   **Backfill Rollback (Track B)**: Execute `node ... --rollback=<path/to/backup.json>` (or restore from the JSON backup captured before commit): replays exact pre-change values inside one PostgreSQL transaction for `User`, all `7` GMP tables, `resetUserPassword` parity, and deletes/logs a compensating `AuditLog` entry without needing to delete immutable R2 blobs.

--------------------------------------------------------------------------------

## 9. Non-Functional Requirements

*   **Performance**: In-memory roster/initial maps eliminate extra database queries on form mounts and report renders. Upfront signature snapshot deduplication runs at most once per unique PNG hash before transactional batch updates in Track B.
*   **Reliability & Data Integrity**: Track B supports dry-run verification prior to pre-change snapshot capture, executes all PostgreSQL mutations inside a single atomic transaction, leaves no `verifiedBy IS NULL` records in scope, and avoids breaking legacy records whose free-text names fall outside the 22-person list.
*   **Security & Access Control**: All target GMP Server Actions verify session + GMP module authorization, reject disabled accounts, block mass-assignment on summary edits via per-model field whitelists sourced from DB pre-reads, reject cross-user profile URL spoofing, and restrict signature route downloads to the signature owner or authorized GMP/Superadmin staff.
*   **Maintainability & Observability**: Shared staff roster, form-event signature bridge, summary field whitelist table, and unified PDF `getBase64Image` helper keep behavior uniform across 30 forms, `MaintenanceSummaryClient`, and 3 PDF generators. Track B emits structured console totals plus a persistent DB `AuditLog` entry carrying compact per-record diffs.

--------------------------------------------------------------------------------

## 10. Detailed Implementation Plan

### Incremental Checkpoints & Consolidated File Allowlist
*   **Checkpoint 1 (Track A.1 — Infrastructure & Security Foundations)**: Implement shared roster, `GmpStaffSelect`, `SignaturePadClient` bridge/state separation, `useMaintenanceDraft` event dispatch, immutable R2 upload/route/auth hardening, PDF `getBase64Image`, and matrix initials -> passes `tsc --noEmit` & unit assertions.
*   **Checkpoint 2 (Track A.2 — Forms, Summary & Action Enforcement)**: Migrate `30` forms (`+ fuv/types.ts`), `MaintenanceSummaryClient`, and `20 + 10 + 1` server action guards -> passes `tsc --noEmit` & `eslint` with zero errors.
*   **Checkpoint 3 (Track B — Backfill & End-to-End QA)**: Execute `--dry-run`, capture JSON snapshot, execute `--apply`, rotate `AUTH_SESSION_VERSION`, verify DB/R2/UI/PDF assertions.

### 10.1 Track A.1 — Shared Roster, Dropdown, Signature, Auth & PDF Infrastructure

*   **`[NEW]` `src/lib/gmpStaff.ts`**
    *   `GMP_STAFF_NAMES` (`readonly` 22-item tuple in user-specified order): `"Shafiq"`, `"Taufik"`, `"Azhar"`, `"Daniel"`, `"Arash"`, `"Husaini"`, `"Syabil"`, `"Syahrizal"`, `"Muhaimin"`, `"Ilham"`, `"Isma"`, `"Ikhwan"`, `"Ashraf"`, `"Nik"`, `"Syamimi"`, `"Aqilah"`, `"Fasihah"`, `"Shafika"`, `"Shaza"`, `"Nabilla"`, `"Ain"`, `"Iffah"`.
    *   `GMP_STAFF_INITIALS` (all 22 unique 3-char codes + legacy single-word overrides):
        *   `Shafiq: "SFQ"`, `Taufik: "TFK"`, `Azhar: "AZR"`, `Daniel: "DNL"`, `Arash: "ARS"`, `Husaini: "HSN"`, `Syabil: "SYB"`, `Syahrizal: "SYZ"`, `Muhaimin: "MHM"`, `Ilham: "ILM"`, `Isma: "ISM"`, `Ikhwan: "IKH"`, `Ashraf: "ASR"`, `Nik: "NIK"`, `Syamimi: "SYM"`, `Aqilah: "AQL"`, `Fasihah: "FH"`, `Shafika: "SFK"`, `Shaza: "SHZ"`, `Nabilla: "NBL"`, `Ain: "AIN"`, `Iffah: "IFF"`.
        *   `getGmpStaffInitial(name: string): string`: Checks trimmed case-insensitive match against `GMP_STAFF_INITIALS` plus preserved legacy overrides `"AYU" -> "AY"`, `"FASIHA" -> "FH"`, `"FH" -> "FH"`, `"FS" -> "FH"`, `"ISKANDAR" -> "IZ"`, `"MIZ" -> "IZ"`, `"SYAFIQ" -> "SFQ"`; else splits multi-word names into first letters (preserving existing `formatInitial` multi-word fallback).
    *   `GMP_STAFF_ALIAS_MAP` & `isSelectedStaffCurrentUser(selectedName: string, sessionUserName?: string | null): boolean`:
        *   Explicit alias map maps `"NORFAZMI SHAFIQ BIN FADUL ZAMDI"` and `"SHAFIQ PRODUCTION"` (trimmed uppercase) -> `"Shafiq"`.
        *   Explicitly blocks non-matching composite names such as `"SYAFIQ MAINTENANCE"` from matching `"Shafiq"`.
        *   Matches other session display names against the selected 22 roster name only via exact normalized match OR unique first-token match when unambiguous (`selected === rosterName` AND session first word matches `rosterName` while excluding `"SYAFIQ"`/`"SHAFIQ"` collision unless mapped cleanly), plus exact case-insensitive trimmed equality for self-signed legacy strings. Returns `false` whenever `selectedName` is empty.
    *   `isAllowedGmpStaffName(value: string, existingLegacyValue?: string | null): boolean`: Returns `true` if `value.trim()` is in `GMP_STAFF_NAMES` or non-empty trimmed equality with `existingLegacyValue` (loaded exclusively from DB on updates, never client input).

*   **`[NEW]` `src/components/ui/GmpStaffSelect.tsx`**
    *   Props: `{ value?: string; defaultValue?: string; onChange?: (value: string) => void; name?: string; id?: string; required?: boolean; disabled?: boolean; className?: string; legacyValue?: string | null }`.
    *   Behavior: Supports React controlled mode (`value !== undefined`) and native uncontrolled `FormData` mode (`name` + `defaultValue=""`). Always renders `<option value="">-- Pilih Nama --</option>` first, then the 22 `GMP_STAFF_NAMES`, plus `<option value={trimmedLegacy}>{trimmedLegacy} (Rekod Lama)</option>` when `legacyValue` is non-empty and not in `GMP_STAFF_NAMES`.

*   **`[MODIFY]` `src/components/ui/SignaturePadClient.tsx`**
    *   Separate state internally so `profileSigUrl` (fetched via Server Action `getCurrentUserSignature()` in `src/app/actions/user.ts` when profile auto-load is allowed) never mixes with explicit record-level `savedSignatureUrl` props. Keep `autoLoadSaved?: boolean` (default `true` for non-GMP callers such as `PMWorkspace` / `PMSummaryClient`), and add optional `clearSignal?: number` so controlled form resets clear the canvas cleanly without unmounting.
    *   Add optional bridge props for zero-state uncontrolled forms: `watchFieldName?: string` and `currentUserName?: string | null`.
    *   Behavior:
        *   Determine `effectiveAutoLoad = watchFieldName ? isSelectedStaffCurrentUser(watchedValue, currentUserName) : autoLoadSaved`.
        *   Render/preview persisted record `savedSignatureUrl` regardless of `effectiveAutoLoad` when editing/viewing existing colleague records.
        *   Attach passive DOM `change` (on parent `<form>` matching `[name="${watchFieldName}"]`) and `reset` listeners (on parent `<form>`): schedule `queueMicrotask` / `requestAnimationFrame` on `reset` so native DOM reset finishes setting `<select>` back to `""` before reading its value, clearing `sigCanvas`, wiping auto-loaded canvas/profile output (`onSave(null)`), and resetting `watchedValue` to `""`.
        *   When `effectiveAutoLoad` switches to `false` (or when clearing on `clearSignal`), clear only any active auto-loaded `profileSigUrl` state and invoke `onSave(null)` ONLY when clearing that auto-loaded profile signature or on explicit clear/reset (never clearing manual canvas strokes or an explicit record-level `savedSignatureUrl` preview). Keep `"Use Profile Signature"` button hidden/disabled when `!effectiveAutoLoad`.

*   **`[MODIFY]` `src/app/forms/maintenance/_components/useMaintenanceDraft.ts`**
    *   In `applyFormValues()`, dispatch `el.dispatchEvent(new Event("change", { bubbles: true }))` immediately after restoring element values so `SignaturePadClient`'s `watchFieldName` listener updates identity state automatically upon draft restoration across all `10` uncontrolled forms (no `<option>` DOM injection; invalid draft strings resolve cleanly to `""`).

*   **`[MODIFY]` `src/lib/signature-storage.ts`, `src/app/actions/user.ts`, `src/app/api/users/[id]/signature/route.ts`**
    *   `uploadSignatureToR2(userId: string, base64DataUrl: string)`: Decode PNG buffer, compute deterministic SHA-256 16-char hash `version` (or caller-verified `/^[a-zA-Z0-9_-]{1,64}$/`), upload to R2 key `signatures/${userId}/${version}.png` with `ContentType: "image/png"`, and always return `/api/users/${userId}/signature?v=${version}`.
    *   `saveUserSignature()` (`user.ts`): Continues calling `uploadSignatureToR2()`, saving the returned `?v=` path in `User.signatureUrl` + `signatureUpdatedAt`.
    *   `removeUserSignature()` (`user.ts`): Clears `User.signatureUrl = null` and `signatureUpdatedAt = new Date()` in PostgreSQL *without* deleting `signatures/${userId}/${version}.png` in R2 so historical GMP forms retain valid image URLs.
    *   `resetUserPassword()` (`user.ts`): Explicitly `select: { id: true, password: true }` and reject reset calls on disabled duplicate tombstones (`user.password.startsWith("!DISABLED_")`).
    *   `GET /api/users/[id]/signature` (`route.ts`):
        *   Verify `session?.user` (`401` if unauthenticated). Resolve `access = await getAccessInfo()` (which enforces `!DISABLED_`) and authorize caller ONLY if `session.user.id === id` OR `access.isSuperAdmin` OR `canAccessGmpForms(access)` OR `canAccessGmpReports(access)` OR `canAccessGmpSummary(access)` (including legacy `MAINTENANCE_*` aliases) OR `access.modules.includes("REMINDERS")` OR `access.modules.includes("MAINTENANCE_DASHBOARD")` (`403` otherwise, keeping `PMWorkspace` / `PMSummaryClient` views working cleanly).
        *   Inspect optional `?v=` parameter: if present, validate against `/^[a-zA-Z0-9_-]{1,64}$/` (`400` on invalid/path-traversal tokens), verify user row exists in DB (`404` if missing user — do *not* fail if `User.signatureUrl` is `null`), fetch `signatures/${id}/${v}.png`, and return with `Cache-Control: private, max-age=31536000, immutable`.
        *   If `?v=` is absent (legacy `?t=` URLs), preserve existing `!user.signatureUrl -> 404` check, fetch `signatures/${id}.png`, and return with `Cache-Control: private, max-age=3600, stale-while-revalidate=86400`.

*   **`[MODIFY]` `src/auth.ts`, `src/auth.config.ts`, `src/lib/access.ts`**
    *   `src/auth.ts` (`authorize`): Reject login immediately if `user.password.startsWith("!DISABLED_")` (avoiding `bcrypt.compare` timing/work).
    *   `src/auth.config.ts`: Update default `AUTH_SESSION_VERSION` fallback (and documented env var if set in production) to `"v3_force_logout_20261211"` after Track B runs to invalidate all active pre-cleanup JWT cookies.
    *   `src/lib/access.ts`: In `getAccessInfo()`, include `password: true` inside the internal Prisma `select` and map `!user || user.password.startsWith("!DISABLED_")` to denied access without exposing the password hash on `UserAccess`; export shared `requireGmpFormActionAccess()` resolving `auth()` + `getAccessInfo()` (`canAccessGmpForms`), returning `{ authorized: false, error }` (`401`/`403`) cleanly for all GMP server actions, and export `verifySignatureSignerMatchesStaff(signatureValue: string, staffName: string, existingPersistedSignature?: string | null): Promise<boolean>`:
        *   Skip ownership check if `existingPersistedSignature && signatureValue === existingPersistedSignature` (preserving existing persisted signatures across edits).
        *   Accept valid `data:image/png;base64,` payloads (`<= 2MB`).
        *   For `/api/users/<uid>/signature` URLs (parsing optional `?v=`/`?t=` query params), verify the `<uid>` user maps to `staffName` via `isSelectedStaffCurrentUser`. Reject any other arbitrary non-image string.

*   **`[NEW]` `src/lib/pdf/getBase64Image.ts` & `[MODIFY]` `src/lib/pdf/generateUVMachinePdf.ts`, `src/lib/pdf/generateWellFlowratePdf.ts`, `src/lib/pdf/generateWaterQualityROPdf.ts`**
    *   Remove duplicated local `getBase64Image()` functions across all `3` PDF files; move to shared `src/lib/pdf/getBase64Image.ts` handling `data:image/...` pass-through and relative/same-origin `fetch(url, { credentials: "same-origin" })` -> PNG data URI conversion (returning `null` safely on errors).
    *   Update `generateUVMachineSlipPdf` (in `generateUVMachinePdf.ts`; `generateUVMachineTablePdf` draws no signatures and stays untouched), `generateWellFlowratePdf` slip generator, and `generateWaterQualityROPdf` slip generator to `await Promise.all(...)` resolved PNG data URIs before `doc.addImage(..., "PNG", ...)`, keeping `[Digital Signature Recorded]` fallback when resolution returns `null`.

*   **`[MODIFY]` `src/app/forms/maintenance/reports/[formType]/page.tsx`**
    *   Replace local `formatInitial` logic with `getGmpStaffInitial(name)` imported from `@/lib/gmpStaff`.

### 10.2 Track A.2 — Thirty (`30`) GMP Forms, Summary Edit & Server Action Enforcement

*   **Uncontrolled `FormData` Forms (`10` files — no extra React staff state required)**:
    *   `src/app/forms/maintenance/lighting/LightingForm.tsx` (`performedBy`), `finished-goods/FinishedGoodsForm.tsx` (`performedBy`), `waste-management/WasteManagementForm.tsx` (`checkedBy`), `waste-disposal/WasteDisposalForm.tsx` (`checkedBy`), `food-handler/FoodHandlerForm.tsx` (`checkedBy` only), `cleaning/CleaningForm.tsx` (`checkedBy`), `pcdm/PCDMForm.tsx` (`checkedBy`), `ftdm/FTDMForm.tsx` (`checkedBy`), `water-quality-ro/WaterQualityROForm.tsx` (`picName`), `well-flowrate/WellFlowrateForm.tsx` (`picName`).
    *   *Changes per file*: Swap `<input name="..." defaultValue={userName} ...>` for `<GmpStaffSelect name="..." defaultValue="" required />` and pass `watchFieldName="<fieldName>" currentUserName={userName}` on `<SignaturePadClient />`.

*   **Controlled `<form onSubmit>` Forms (`7` files)**:
    *   `lfcr/LFCRForm.tsx` (`checkedBy` only), `mgl/MGLForm.tsx`, `mgb/MGBForm.tsx`, `mwl/MWLForm.tsx`, `mwb/MWBForm.tsx`, `mpl/MPLForm.tsx`, `mpb/MPBForm.tsx` (`checkedBy`).
    *   *Changes per file*: Initialize `checkedBy` state to `""` (not `userName`), replace `<input>` with `<GmpStaffSelect value={checkedBy} onChange={setCheckedBy} required />`, reset to `""` after submit and sync `draft.apply` (`v.checkedBy ?? ""`), pass `autoLoadSaved={isSelectedStaffCurrentUser(checkedBy, userName)}` to `<SignaturePadClient />`, and add `clearSignal` / reset handling on post-submit reset.

*   **Controlled `<button onClick>` Forms (`12` forms + `1` types helper)**:
    *   `pmir/PMIRForm.tsx`, `pmr/PMRForm.tsx`, `fbsr/FBSRForm.tsx` (`doneBy`), `dqip/DQIPForm.tsx`, `qcdr/QCDRForm.tsx`, `fpir/FPIRForm.tsx`, `wqtr/WQTRForm.tsx`, `sef/SEFForm.tsx`, `mer/MERForm.tsx` (`legacyValue={currentExisting?.checkedBy}`), `maintenance-record/MaintenanceRecordForm.tsx` (`legacyValue` read from active `selectedLine`+`selectedShift` slot of `existingRecord`; optional `verifiedBy` pad passes `autoLoadSaved={false}`), `uv-machine-3-in-1/UVMachineForm.tsx` (`line1Pic`/`line2Pic` initialized to `""`, `legacyValue` from `existingRecord`, independent persisted `existingLine1Signature`/`existingLine2Signature` passed to `savedSignatureUrl`, independent `autoLoadSaved` per line), `fuv/FUVForm.tsx` + `[MODIFY] src/app/forms/maintenance/fuv/types.ts` (header `checkedBy` & `getDefaultShiftRows` default `""` instead of `userName`, header + row cells use `<GmpStaffSelect legacyValue={...} />`, remove misleading header name from `"Saved Signature"` banner, add `draftAppliedRef` priority guard on `[date, shift]` `useEffect`, and require non-empty header `checkedBy` on both client and server).
    *   *Error UI & Guards*: Use existing local `setError(...)` / `setErrorMessage(...)` alert state (not toast popups) to block empty selections before server calls (per-`submissionType` line validation on `UVMachineForm`).

*   **Static Display Conversion (`1` file)**:
    *   `ivvi/IVVIForm.tsx`: Replace static `{userName}` with `<GmpStaffSelect value={checkedBy} onChange={setCheckedBy} required />` initialized to `""`, add `setError` guard on submit, wire `autoLoadSaved={isSelectedStaffCurrentUser(checkedBy, userName)}` to performer pad, and pass `autoLoadSaved={false}` to optional `verifiedBy` pad.

*   **Summary Edit Modal (`src/app/forms/maintenance/summary/MaintenanceSummaryClient.tsx`)**:
    *   Add `"staff"` to `FieldType` and convert ONLY real editable operator keys present in `FIELD_CONFIG`:
        *   `checkedBy` across `24` GMP entries (`mer`, `pmr`, `pmir`, `waste-management`, `waste-disposal`, `food-handler`, `cleaning`, `pcdm`, `ftdm`, `dqip`, `qcdr`, `fpir`, `wqtr`, `sef`, `maintenance-record`, `fuv`, `ivvi`, `lfcr`, `mgl`, `mgb`, `mwl`, `mwb`, `mpl`, `mpb`).
        *   `performedBy` on `lighting` & `finished-goods`.
        *   `doneBy` on `fbsr`.
        *   `line1Pic` & `line2Pic` on `uv-machine-3-in-1` (do **not** mark nullable `line1Pic`/`line2Pic` `required` unless that field currently holds a non-empty value or the operator fills that line).
    *   Pass `legacyValue={originalRecord[field.key]}` when rendering `<GmpStaffSelect>`. Leave excluded forms (`pcs`, `chemical-control`, `vchif`, `retention-sample`) untouched.

*   **3-Tier Server-Side Action Hardening (`src/app/actions/maintenance-summary.ts` + `30` GMP Form `actions.ts`)**:

| Action Tier | Files Covered | Auth & Validation Contract |
| :--- | :--- | :--- |
| **Tier 1: `FormData` Actions (`10`)** | `lighting`, `finished-goods`, `waste-management`, `waste-disposal`, `food-handler`, `cleaning`, `pcdm`, `ftdm`, `water-quality-ro`, `well-flowrate` | Enforce `requireGmpFormActionAccess()`, `.trim()` staff field, require non-empty `performedSignature`, check `isAllowedGmpStaffName(val, null)` (new create), call `verifySignatureSignerMatchesStaff()`, and `revalidatePath("/forms/maintenance/summary")`. |
| **Tier 2: Controlled / Upsert Actions (`20`)** | `pmir`, `pmr`, `fbsr`, `dqip`, `qcdr`, `fpir`, `wqtr`, `sef`, `mer`, `lfcr`, `mgl`, `mgb`, `mwl`, `mwb`, `mpl`, `mpb`, `ivvi`, `fuv`, `maintenance-record` (both `saveMaintenanceShiftRecord` & `createMaintenanceEquipmentRecord`), `uv-machine-3-in-1` | Enforce `requireGmpFormActionAccess()` across **all exported actions** in those `20` files (including reads/upserts and delete actions such as `deleteHazardProcessRecord` and `deleteUVMachineRecord`), `.trim()` staff field (`checkedBy`/`doneBy`; `uv-machine-3-in-1` validates `line1Pic`/`line1Signature` for `LINE1`/`BOTH` and `line2Pic`/`line2Signature` for `LINE2`/`BOTH`), require signature on create (or keep existing signature on edit), validate `isAllowedGmpStaffName(val, existingRecordLegacy)` using DB-fetched `existingLegacyValue` on upsert edits, verify signature via `verifySignatureSignerMatchesStaff(sig, val, existingSig)`, and revalidate `/forms/maintenance/summary`. |
| **Tier 3: Summary Edit (`maintenance-summary.ts`)** | `updateMaintenanceRecord` | Retain `requireGmpSummaryAccess()`, fetch existing record via `findUnique`, replace raw `data` pass-through with explicit per-`formType` writable field allowlists (blocking `verified*`/`isLocked`/`Audit*` mutation), and validate updated `"staff"` fields with `isAllowedGmpStaffName(val, dbExisting[field])` (allowing nullable `line1Pic`/`line2Pic` null/empty only when that line is unpopulated/unchanged). |

### 10.3 Explicit Scope Exclusions

| Excluded Form / Field | Rationale |
| :--- | :--- |
| `ChemicalControlForm.tsx` (`takenBy`, `returnBy`) | Dual operator/QC chemical handover tracking outside 22-person roster. |
| `PCSForm.tsx` (`servicedBy`) | External pest-control vendor technician. |
| `VCHIFForm.tsx` (`inspectorName`, `driverName`) | External/security logistics and driver tracking. |
| `FoodHandlerForm.tsx` (`employeeName`) | Employee being audited (only `checkedBy` becomes dropdown). |
| `LFCRForm.tsx` (`supervisedBy`) | Distinct supervisor sign-off column. |
| `RetentionSampleForm.tsx` (`preparedByName`) | Server-locked to `access.name` for sample custody. |
| `ProductRecallForm.tsx` & `src/app/forms/maintenance/pallet-transfer/new/PalletTransferForm.tsx` | Read-only QC recall & warehouse/driver pallet transfer outside GMP checklists. |
| All optional `verifiedBy` fields + non-existent summary keys (`picName`, `checkedBy800M`–`425N`) | Only verifier `autoLoadSaved={false}` canvas behavior applies on `MaintenanceRecordForm`/`IVVIForm`; summary scope stays strictly within existing `FIELD_CONFIG` keys. |

### 10.4 Track B — One-Time Data, Identity & Immutable Signature Backfill

#### 1. Windows CLI & Execution Prerequisites
*   **`[NEW - SCRATCH]` `<artifactDir>/scratch/remediate-gmp-batch2.cjs`** (not committed to git; `<artifactDir>` = `C:\Users\user\.gemini\antigravity\brain\20eac8ee-6d72-4702-86c0-9ec696a9d3cf`).
*   Set `NODE_PATH` to main repo dependencies (`C:\Users\user\Documents\All in One System\node_modules`) when invoking from worktree (or execute under temporary NTFS `node_modules` junction `mklink /J`), loading `.env`, `pg` + `@prisma/adapter-pg`, and `@aws-sdk/client-s3` directly to avoid Next `"server-only"` errors.
*   Supported CLI flags: `--dry-run` (default, prints exact candidate counts/IDs with zero R2/DB writes), `--backup-dir=<path>` (defaults to `<artifactDir>/scratch`), `--apply` (captures backup -> uploads R2 -> commits single atomic transaction), and `--rollback=<backupFile>` (replays pre-change values inside single DB transaction).

#### 2. Pre-Change Snapshot & Deterministic R2 Acquisition (Order of Operations)
1.  **Database Backup First**: Query and serialize full pre-mutation columns + IDs across `User` (`syafiq@bubbleso2.com`, `shafiq@bubbleso2.com`, `firdaus@bubbleso2.com`) and all `7` GMP tables (`MaintenanceWasteManagement`, `MaintenanceMonitoringEquipment`, `MaintenancePreventiveInspection`, `MaintenancePreventiveRecord`, `MaintenanceEquipmentRecord`, `MaintenanceFiltrationBackwash`, `MaintenanceLighting`) plus Firdaus's existing R2 PNG bytes (Base64) into `<backup-dir>/gmp-remediation-batch2-backup-<timestamp>.json` *before* touching R2 or PostgreSQL. Abort immediately if Firdaus's R2 PNG is missing or corrupt.
2.  **Syafiq Source PNG Extraction**: Query `"Shafiq Production"`'s latest `MaintenanceMonitoringEquipment` (else `MaintenancePreventiveInspection`) record sorted by `createdAt DESC, id DESC` with `performedSignature LIKE 'data:image/png;base64,%'`, verify PNG header magic bytes (`89 50 4E 47`), and derive deterministic SHA-256 16-char hashes for Syafiq (`syafiqVersion`) and Firdaus (`firdausVersion`).
3.  **Immutable R2 Uploads**: Upload `signatures/<syafiqId>/<syafiqVersion>.png` and `signatures/<firdausId>/<firdausVersion>.png` via S3 `PutObject` (`ContentType: "image/png"`), yielding `syafiqSigUrl = "/api/users/<syafiqId>/signature?v=" + syafiqVersion` and `firdausSigUrl = "/api/users/<firdausId>/signature?v=" + firdausVersion`.

#### 3. Atomic PostgreSQL Remediation Transaction (`prisma.$transaction(..., { timeout: 60000 })`)
Execute every database write inside one atomic transaction:
1.  **Identity Merge & Duplicate Tombstone (`User`)**:
    *   Update `User` (`2b58f4f4-a486-4c06-914b-8aa789191c4d`, `syafiq@bubbleso2.com`): `signatureUrl = syafiqSigUrl`, `signatureUpdatedAt = now`.
    *   Update `User` (`549fb708-3b6c-45df-b13f-973332f48f52`, `shafiq@bubbleso2.com`): `modules = []`, `password = "!DISABLED_DUPLICATE_OF_syafiq@bubbleso2.com"` (row retained for FK integrity).
2.  **`SGMP/07/WMDR` (`MaintenanceWasteManagement`, `389` rows)**: Update all rows captured in pre-run snapshot (`date <= 2026-12-31T23:59:59+08:00 AND createdAt <= runStartedAt`, exact ID list from backup): `checkedBy = "Shafiq"`, `performedSignature = syafiqSigUrl`, `verifiedBy = "Firdaus"`, `verifiedSignature = firdausSigUrl` (schema has no `verifiedAt`).
3.  **`SGMP/11/MER` (`MaintenanceMonitoringEquipment`, `351` total rows)**:
    *   Update prior normalized subset (`checkedBy` matching `/^SYAFIQ$/i`, `78` rows): `checkedBy = "Shafiq"`, `performedSignature = syafiqSigUrl` (preserving `verifiedBy = "Firdaus"`).
    *   Update all `verifiedBy IS NULL` rows (`273` rows, preserving original `checkedBy` & `performedSignature`): `verifiedBy = "Firdaus"`, `verifiedSignature = firdausSigUrl`, `verifiedAt = now`.
    *   Identify November 2026 (`2026-11-01T00:00:00+08:00` .. `2026-11-30T23:59:59+08:00` in MYT `+08:00`) `LINE 1 (800ML)` `AM`-only dates (`Nov 2–5, 9–10, 12–14, 16–19`, asserting via pre-check that `0` `PM` rows exist for those `13` dates), update `shift = "PM"`, and convert trailing `AM$` (`case-insensitive`, skipping non-`AM` fallback gracefully with log warning if encountered) in `inspectionTime` to `PM`. Leave all `9` overlapping dates (`Nov 20, 21, 23–28, 30`) untouched.
4.  **Segregated One-Time Verification Across 5 Remaining Models (`284` rows — no `verifiedAt` columns on schemas)**:
    *   Performer matcher helper identifies Syafiq checkers matching `/^shafiq(\s+production)?$/i` or `/norfazmi\s+shafiq/i` (explicitly excluding `"Syafiq Maintenance"` or non-matching names).
    *   **`MaintenancePreventiveInspection` (`PMIR`, `189`)**, **`MaintenancePreventiveRecord` (`PMR`, `2`)**, **`MaintenanceFiltrationBackwash` (`FBSR`, `30`)**, **`MaintenanceLighting` (`LIR`, `1`)**: Update `verifiedBy IS NULL` rows using `"Firdaus"` + `firdausSigUrl` if checker matches Syafiq (`54 + 1 + 30 = 85` rows across these 4), else `"NORFAZMI SHAFIQ BIN FADUL ZAMDI"` + `syafiqSigUrl` (`135 + 1 + 1 = 137` rows).
    *   **`MaintenanceEquipmentRecord` (`MR`, `62` rows)**:
        *   For each of the 4 slots (`800M`, `800N`, `425M`, `425N`), populate `verifiedBy{Slot}` and `verifiedSig{Slot}` ONLY when slot is active and unverified (`Boolean(checkedBy{Slot} || signature{Slot}) && !verifiedBy{Slot}`), attributing verifier by that slot's `checkedBy{Slot}` (Syafiq -> `"Firdaus"` + `firdausSigUrl`; else `"NORFAZMI SHAFIQ BIN FADUL ZAMDI"` + `syafiqSigUrl`).
        *   For top-level `verifiedBy` / `verifiedSignature`: if top-level `checkedBy` is non-empty, resolve top-level verifier solely from top-level `checkedBy` (`"Firdaus"` if Syafiq, else `"NORFAZMI SHAFIQ BIN FADUL ZAMDI"` — independent of any individual slot `verifiedBy{Slot}` attribution); if top-level `checkedBy` is empty `""`, resolve top-level verifier by active-slot precedence (`"Firdaus"` if any active slot was checked by Syafiq, else `"NORFAZMI SHAFIQ BIN FADUL ZAMDI"`).
5.  **Persistent DB `AuditLog`**: Insert an `AuditLog` entry inside the same transaction using verified `AuditLog` schema columns (`action: "BULK_GMP_REMEDIATION"`, nullable `userId: <executingSuperAdminId | null>`, required non-null `userName: "<ExecutorName> (CLI Remediation)"`, nullable `details: JSON.stringify({ tables, perRecordDiffsCount, compactDiffSummary })` — note `AuditLog` has no `userRole`/`module` columns in `prisma/schema.prisma`).

--------------------------------------------------------------------------------

## 11. Verification Plan

1.  **Static Build & Worktree Setup Checks** (via temporary NTFS junction `mklink /J node_modules "C:\Users\user\Documents\All in One System\node_modules"` removed in `finally`):
    *   `npx tsc --noEmit`: Confirm `0` new TypeScript errors in touched files.
    *   `npx eslint` across all modified/created `.ts`/`.tsx` files: Confirm `0` ESLint errors/warnings.
2.  **Pure Helper Unit Assertions**:
    *   Assert `GMP_STAFF_NAMES.length === 22` and `GMP_STAFF_INITIALS` yields `22` unique initial strings + `"AYU"` -> `"AY"`, `"FASIHA"` -> `"FH"`, `"FH"` -> `"FH"`, `"FS"` -> `"FH"`, `"ISKANDAR"` -> `"IZ"`, `"MIZ"` -> `"IZ"`, `"SYAFIQ"` -> `"SFQ"`.
    *   Assert `isSelectedStaffCurrentUser("Shafiq", "NORFAZMI SHAFIQ BIN FADUL ZAMDI") === true`, `isSelectedStaffCurrentUser("Taufik", "NORFAZMI SHAFIQ BIN FADUL ZAMDI") === false`, `isSelectedStaffCurrentUser("Shafiq", "Syafiq Maintenance") === false`, and `isSelectedStaffCurrentUser("", "NORFAZMI SHAFIQ BIN FADUL ZAMDI") === false`.
    *   Assert `isAllowedGmpStaffName("Invalid", "alif Production") === false`, `isAllowedGmpStaffName("alif Production", "alif Production") === true`, `isAllowedGmpStaffName("alif Production", null) === false`.
3.  **API Route, Auth & Server-Action Negative Tests**:
    *   `/api/users/[id]/signature`: Assert `401` unauthenticated, `403` for authenticated users without `id === session.user.id` / GMP / Superadmin / `REMINDERS` / `MAINTENANCE_DASHBOARD` access, `400` on `?v=../etc`, `200` (`immutable` header) for valid `?v=` even when `User.signatureUrl` is `null` (also test authorized `REMINDERS`/`MAINTENANCE_*` user access), and `?t=` backward-compatibility for unversioned legacy objects.
    *   `auth.ts` / `user.ts`: Assert tombstoned `shafiq@bubbleso2.com` fails `authorize()`, `getAccessInfo()`, and `resetUserPassword()`.
    *   Server actions: Assert unauthorized session rejection (`401`/`403`), whitespace/empty submission rejection, invalid non-roster string rejection on create, client spoofing `/api/users/<syafiqId>/signature` paired with `"Taufik"` rejected, `updateMaintenanceRecord` ignoring/rejecting unwhitelisted fields (`verifiedBy`, `isLocked`) and honoring DB-loaded `existingLegacyValue` on legacy edits while allowing single-line nullable `line1Pic`/`line2Pic` updates on `uv-machine-3-in-1`.
4.  **Track B Dry-Run, Apply & Database State Verification**:
    *   `remediate-gmp-batch2.cjs --dry-run` matches audited counts (`WMDR: 389`, `MER: 78 + 273 + 13 AM->PM`, `PMIR: 189`, `PMR: 2`, `MR: 62`, `FBSR: 30`, `LIR: 1`).
    *   Post `--apply`: verify JSON backup written, `AuditLog` row recorded, `User` (`syafiq@bubbleso2.com`) has `?v=` URL, `shafiq@bubbleso2.com` has `modules: []` & `!DISABLED_...`, `0` unverified rows remain across all `7` GMP models + active `MR` slots, `0` self-verified rows (`Syafiq` checker paired with `Firdaus`), non-Syafiq rows verified by `"NORFAZMI SHAFIQ BIN FADUL ZAMDI"`, all `13` shifted November `MER` rows now on `shift = "PM"` with `"PM"` inspection times, and all `9` overlapping Nov dates intact.
5.  **Browser UI, Draft Bridge & PDF Slip End-to-End Checks**:
    *   Verify uncontrolled `FormData` (`WasteDisposalForm`), controlled `<form>` (`MGLForm`), `<button>` (`MERForm`, `FUVForm`, `UVMachineForm`, `MaintenanceRecordForm`), and `IVVIForm` default to `"-- Pilih Nama --"`, block unselected submission, restore drafts via `change` event sync cleanly, clear `SignaturePadClient` canvas on native `form.reset` and when switching dropdown away from self, and retain `(Rekod Lama)` when editing legacy rows (`alif Production` test fixture) and in `MaintenanceSummaryClient`.
    *   Verify `generateUVMachineSlipPdf`, `generateWellFlowratePdf`, and `generateWaterQualityROPdf` render `?v=` PNG images into PDF slip boxes (and fall back cleanly to `[Digital Signature Recorded]` on broken URLs) and `/forms/maintenance/reports/[formType]` shows unique initials for `Shafiq`, `Syabil`, `Syahrizal`, `Syamimi`, `Shafika`, `Shaza`.
