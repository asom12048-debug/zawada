# Retailer phone onboarding

Retailer phone registration is not connected to an SMS vendor in this clean baseline. Existing retailer accounts continue to sign in normally. New self-service SMS registration and SMS recovery remain unavailable until a replacement verification adapter is selected, reviewed, provisioned and tested.

## Available enrollment path

- **Field-agent enrollment:** may be enabled with `RETAILER_VERIFICATION_MODE=agent_presence`. Only an authenticated, enabled field agent can enroll a shop. The owner must be physically present, consent in person, and the agent must enter the owner's normalized phone number a second time.
- **Production safeguard:** also set `RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED=true` only after the operator accepts the weaker human-attestation model. Without that exact value the pilot is refused.
- This process is not proof of phone ownership. The actor, store and verification mode are recorded in a security audit event. Never log temporary credentials or full phone numbers.
- **SMS registration:** disabled. No legacy SMS provider endpoint, account identifier or secret is shipped in this baseline. Adding a replacement requires a provider adapter and tests for wrong recipient, replay, expiry, attempt limits, concurrency and outage behavior.
- **Password recovery:** self-service recovery remains disabled. Administrators use the protected credential-reset process.

## Reconnecting a new verification provider

1. Select a new provider and create fresh credentials in its own secret manager.
2. Implement the provider behind the existing `retailer-sms-verify` interface; do not add provider credentials to source control or client-side variables.
3. Add mocked contract tests and an isolated end-to-end test with a provider test account.
4. Verify registration, duplicate registration, expiry, replay, rate limits, phone ownership, and outage behavior.
5. Keep registration and recovery purposes separated, and require explicit production configuration.
6. Only enable the provider after review and staging sign-off.

## Delivery data

New orders snapshot the registered shop destination. Under each workspace's `مواقع المحلات` section, admins can see saved order destinations, and drivers can see destinations for orders assigned to them in active delivery runs or open shifts. Map links are generated only when the operator chooses them; no map API key or connected map account is required. Existing orders without a snapshot are unchanged.
