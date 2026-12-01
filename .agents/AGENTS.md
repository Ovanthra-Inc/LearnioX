Inspect all installed workspace skills inside `.agents/skills/`.

For each skill:
- Read its SKILL.md metadata.
- Identify its purpose, activation conditions and available resources.
- Verify that the skill is discoverable and usable.
- Identify overlapping responsibilities between skills.

Do not modify any skill or application code. Do not execute bundled scripts without reviewing their purpose and obtaining approval.

Return a table containing skill name, purpose, location, activation method and readiness status.

---

## 1. Project Vision & Core Identity
**LearnioX** is a **Multi-Tenant Ed-Tech Operating System** combining:
$$\text{LearnioX} = \text{YouTube (Discovery)} + \text{Udemy (Marketplace)} + \text{Graphy/Teachmint (Institution Studio)} + \text{Patreon (Memberships)} + \text{AI Operations}$$

- **Core Motto**: *"A single educator or creator should be able to run an entire online coaching institution autonomously with the power of AI, automation, and integrated business tools."*
- **Tenant Entity = Institution**: A "channel" in LearnioX is an **Institution Workspace** (e.g. coaching academy, university, creator collective) with team RBAC, custom branding, and private/public courses—not merely an individual profile.
---