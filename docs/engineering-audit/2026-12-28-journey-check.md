# User journey check — 2026-12-28

This run used local Chrome and the Next.js development server. The browser specs use mocked responses where defined. The application services were not running, so these results do not establish full-stack coverage. The journey numbers follow the [E2E inventory](11-e2e-testing-patterns.md).

| # | Journey | Result in this run |
|---:|---|---|
| 1 | Email registration and login | Not run |
| 2 | Google sign-in | Not run |
| 3 | Logout and session refresh | Not run |
| 4 | Password recovery | Not run |
| 5 | Institution creation and management | Partial pass: directory, studio display and retry |
| 6 | Institution switching | Not run |
| 7 | User permissions | Not run |
| 8 | Course creation and publication | Partial pass: draft save and curriculum navigation |
| 9 | Course enrollment and learning | Partial pass: legacy course links and quiz failure display |
| 10 | Video upload and playback | Not run |
| 11 | Assessments and AI evaluation | Partial pass: quiz result display |
| 12 | AI tutor streaming | Partial pass: streamed answer and follow-up display |
| 13 | AI institution setup | Not run |
| 14 | Live classroom and waiting room | Not run |
| 15 | Community chat | Partial pass: selected channel and message display |
| 16 | Course checkout and refunds | Not run |
| 17 | Platform subscriptions and billing | Partial pass: receipt display and pricing period toggle |
| 18 | Module installations and entitlements | Partial pass: tools catalog search only |
| 19 | Certificates and verification | Not run |
| 20 | Platform administration | Not run |
| 21 | Search and discovery | Pass for selected search and mobile scenarios |

Thirteen selected browser checks passed across two runs. The mobile search check initially failed and passed after the form used native GET submission for nonempty searches. The form still opens the search dialog for an empty search when JavaScript is available. Tutor, billing, community, course draft, pricing and tools catalog checks were added to the smoke suite. Publication, installation and entitlement flows remain unverified.
