# Anonymous UX Clarity Specification

## Problem Statement

Users and contributors currently confuse the two distinct codes generated in the anonymous consumer flow: the `accessKey` (~56 character Base64URL string acting as an account credential) shown at start, and the `trackingCode` (`XXXX-XXXX-XXXX` case identifier) shown at ticket submission. Without clear mental models, users mistake the `accessKey` for a ticket protocol and wonder why it looks like a hash or why it does not match the tracking code format.

## Goals

- [ ] Distinguish the account credential (`accessKey`) from the ticket identifier (`trackingCode`) across anonymous flow UI components.
- [ ] Maintain 100% adherence to security guidelines: `accessKey` remains an unrecoverable private credential, while `trackingCode` remains a non-credential public identifier.
- [ ] Zero changes to backend contracts, DB schemas, or cryptographic implementations.

## Out of Scope

Explicitly excluded to prevent architectural drift:

| Feature | Reason |
| --- | --- |
| Changing `accessKey` format | Violates immutable contract and requires DB migration |
| Using `trackingCode` as login credential | Violates Rule 1: `trackingCode` is public plain-text |
| Issuing `trackingCode` at consumer registration | Violates aggregate model: consumers can file multiple tickets |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Terminology for `accessKey` | "Chave Secreta de Acesso (Sua Senha de Retorno)" | Immediately conveys that this is an account password for returning, not a ticket tracking code | y |
| Terminology for `trackingCode` | "Código de Acompanhamento (Protocolo do Chamado)" | Clarifies that this identifies the specific complaint filed | y |
| Scope of modification | Frontend presentation layer only (`apps/web`) | Avoids touching verified backend security and contracts | y |

**Open questions:** none - all resolved or logged above.

---

## User Stories

### P1: Clarify Access Key Presentation ⭐ MVP

**User Story**: As an anonymous consumer, I want to understand clearly that the access key presented to me is my private account credential (my password) so that I do not mistake it for a ticket tracking protocol.

**Why P1**: Crucial for correct user mental model and prevents credential loss or confusion.

**Acceptance Criteria**:

1. The system SHALL display the access key within a dedicated secret credential block with title "Chave Secreta de Acesso".
2. The system SHALL explicitly state that the access key acts as the user's password to return to the system.
3. The system SHALL maintain the existing copy button and mandatory confirmation checkbox before proceeding.
4. IF clipboard copy is clicked, THEN the system SHALL copy the full access key and provide accessible feedback.

**Independent Test**: Mount `AccessKeyNotice` with an access key and verify the updated semantic headings and explanatory guidance are rendered and testable via screen readers and unit tests.

---

### P2: Clarify Tracking Code Presentation on Ticket Submission

**User Story**: As an anonymous consumer who just submitted a complaint, I want to understand that the tracking code is the specific protocol of this complaint, and see how it relates to my previously saved access key.

**Why P2**: Closes the loop between the two codes so the user understands how each is used.

**Acceptance Criteria**:

1. The system SHALL label the tracking code as "Código de Acompanhamento (Protocolo do Chamado)".
2. WHILE the current user is anonymous, the system SHALL explicitly advise that this code identifies the complaint, but requires the previously saved access key to log back in.
3. The system SHALL provide a copy button for the tracking code with visual confirmation.

**Independent Test**: Mount `RegistrationSuccess` with `anonymous=true` and verify the protocol label and dual-code contextual explanation render correctly.

---

## Edge Cases

- IF the clipboard API is unavailable, THEN the system SHALL instruct the user to select and copy manually.
- IF the user tries to proceed without confirming they saved the access key, THEN the system SHALL keep the continuation button disabled.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| AUTH-01 | P1: Clarify Access Key Presentation | Tasks | Verified |
| AUTH-02 | P1: Secret Credential Copy & Guard | Tasks | Verified |
| TKT-01 | P2: Clarify Tracking Code Presentation | Tasks | Verified |
| TKT-02 | P2: Contextual Anonymous Disclaimer | Tasks | Verified |

**Coverage:** 4 total, 4 mapped to tasks, 0 unmapped.

---

## Success Criteria

- [ ] Clear semantic labeling separating "Chave Secreta de Acesso" from "Código de Acompanhamento (Protocolo)".
- [ ] 100% of frontend test suite (`pnpm --filter @residencia/web test`) passing with no regressions.
- [ ] No contract drift or schema changes introduced.
