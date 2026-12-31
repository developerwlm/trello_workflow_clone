# Access Control Matrix (Zero-Trust RBAC)

Evaluated on the backend (`server/src/security/authorization/`) for every protected request using authenticated identity, `accountStatus === 'active'`, `tokenVersion`, workspace membership, board membership, and `securityRole`.

| Permission | Board Member | Board Owner | Workspace Normal | Workspace Admin | Security Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `BOARD_READ` / `UPDATE` | Yes | Yes | - | - | - |
| `BOARD_DELETE` / `BOARD_MEMBERS_MANAGE` | No | Yes | - | (Admin-only policy supported) | - |
| `CARD_READ` / `CREATE` / `UPDATE` / `DELETE` | Yes | Yes | - | - | - |
| `WORKSPACE_READ` / `WORKSPACE_EXPORT` | - | - | Yes | Yes | - |
| `WORKSPACE_UPDATE` / `WORKSPACE_MEMBERS_MANAGE` | - | - | No | Yes | - |
| `DOCUMENT_UPLOAD` / `VIEW` / `DOWNLOAD` / `REPLACE` | Yes* | Yes | - | - | - |
| `DOCUMENT_VERIFY` (Approve/Quarantine) | No | Yes | No | Yes | Yes |
| `DOCUMENT_DELETE` | No | Yes | No | No | Yes |
| `SECURITY_AUDIT_VIEW` / `SECURITY_ADMIN` | No | No | No | No | Yes |

\*Restricted by `SecurityDocument.accessPolicy` (`board_member`, `board_owner`, `workspace_admin`) and blocked (`423`) while `pending_verification` or `quarantined`.

## Promoting Initial Security Administrator
Run cleanly from `d:\trello_workflow_clone\server`:
```bash
node src/utils/promoteSecurityAdmin.js <user-email>
```
