# Admin-managed password recovery: implementation gate

Status: design only, **not implemented**. Do not enable in production or merge until code and tests are complete.

## Policy
- Retailer login identifier is a normalized Palestinian mobile number. Do not treat a synthetic internal `User.email` as a real email address without an explicit schema/auth migration.
- Authorized field agents enroll shops and hand over a cryptographically generated temporary password in person, displayed once. Keep the one-time 24-hour temporary-secret expiry and require a new password twice on first login. Retailer minimum: 10 characters; staff minimum: 16.
- Remove SMS-based password recovery completely, including server actions, routes, and UI. Do not remove enrollment verification as an accidental side effect.
- Only authenticated ADMIN may reset another user's password. Verify the target identity operationally, generate a new random temporary password, store only a bcrypt hash, set `passwordChangeRequired`, revoke existing sessions, and display the new secret once. Never expose the old password or put any password in logs or audit events.
- Audit every reset with actor ID, target ID, timestamp and result. Protect the reset route with server-side role checks, rate limiting, and a re-authentication step when supported. Define a separate recovery policy for compromised ADMIN accounts.

## Test gates
- Negative role authorization: anonymous, RETAILER, DRIVER, ACCOUNTANT rejected; ADMIN allowed.
- Old sessions and old password fail after reset; first login redirects to password change; two new password fields must match.
- Expired and reused temporary credentials rejected, including concurrent redemption.
- SMS recovery endpoints reject without sending SMS or writing to the database.
- PostgreSQL integration proves atomic password update, session revocation, and audit record.
- Run `npm run lint`, `npm run typecheck`, `npm run test:run`, and relevant PostgreSQL integration checks; document actual results.

## Scope separation
Implement admin-managed recovery in this PR only. Keep field enrollment and first-login enforcement in a separate, small PR (review existing #124). No auto-merge or production mutation.
