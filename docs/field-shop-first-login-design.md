# Field-enrolled shop first-login design (proposal)

Status: proposed, implementation pending. Keep the PR draft until all security tests pass.

- Keep existing field-agent authorization and SMS registration verification.
- Keep the one-time 24-hour temporary secret in `ShopFieldEnrollment`.
- Store the temporary secret as the initial bcrypt `User.passwordHash`, with `passwordChangeRequired=true`, only for field-enrolled retailers.
- Allow initial login with the issued secret only while enrollment is unactivated and unexpired. Existing activated and self-registered retailer login remains unchanged.
- Reuse middleware's forced `/change-password` redirect and `/api/account/change-password` API 403 gate.
- Atomically consume the enrollment, set `activatedAt`, rotate password hash, clear `passwordChangeRequired`, and revoke the old session via credential version.
- Keep legacy `/activate-shop` compatible for previously issued secrets without allowing replay.
- Role-aware new password minimum: retailers 10 characters (consistent with existing retailer password policy), staff 16; derive role from database.
- Test expired and reused secrets, forced redirect, API 403, role-aware minimum, and session revocation, including real PostgreSQL integration.
- No changes to financial sales reports or production data.
