# Retailer phone onboarding

New retailers register at `/register` and sign in using a verified Palestinian mobile number and a password. The legacy email flows are unchanged and legacy accounts are not automatically enrolled in SMS recovery. A phone already present on a legacy account must be handled through a separately verified migration rather than opening a second account.

## Verification modes

- **Normal production:** explicitly configure `RETAILER_VERIFICATION_MODE=twilio` and inject `TWILIO_VERIFY_REGISTER_SID`, `TWILIO_VERIFY_RESET_SID`, `TWILIO_VERIFY_API_KEY`, `TWILIO_VERIFY_API_SECRET` through the deployment secret manager. Registration and password reset continue to use Twilio Verify. The service IDs must differ. Never commit credentials.
- **Limited field-agent pilot:** `RETAILER_VERIFICATION_MODE=agent_presence`. Only an authenticated, enabled field agent may enroll a shop. The owner must consent in person and the agent must type the owner's normalized phone number a second time to attest the match. No SMS code is issued in this mode. The mode and actor/store ID are recorded in a security audit event; never log the temporary secret or full phone number. This is a weaker, human-attested verification method, not equivalent to Twilio ownership proof.
- **Production pilot safeguard:** also set `RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED=true` to enable the pilot in `NODE_ENV=production`. Without that exact value the pilot is refused. `false`, missing, unknown modes and missing Twilio credentials fail closed. Do not set the confirmation variable in normal production.
- Self-registration and SMS password reset **never** fall back to agent presence. In pilot mode these flows are unavailable until a separate verified recovery method is provided. Pilot users must be informed of this limitation before enrollment.
- Mode changes should be coordinated with operations. Audit records must be reviewed before enabling or expanding the pilot. Do not treat an agent's attestation as proof of possession of a phone number.

## Deployment

- Apply the repository's PostgreSQL migrations before deploying application code.
- Use HTTPS for geolocation. Review the geolocation header at `/register` and ensure the reverse proxy does not override it.
- Confirm Verify support and billing settings for the intended Palestinian carriers, then perform a controlled test on numbers you own or have permission to use. Test registration, duplicate registration, password reset, delivery assignment and access denial before enabling this on a production deployment.

## Delivery data

New orders snapshot the registered shop destination. Under each workspace's `مواقع المحلات` section, admins can see the saved order destinations, and drivers can see destinations for orders assigned to them in active delivery runs or their open shifts. The matching Google Maps destination is opened only when the operator chooses it. Existing orders without a snapshot are unchanged.
