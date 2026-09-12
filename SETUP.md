# Finish connecting Astra

## Google sign-in, email and calendar

Use a dedicated **Astra Company OS** Google Cloud project, not the existing North Star or Meta Clinic projects. No paid OpenAI API account is involved.

1. In Google Auth Platform, configure the app name, your support contact, audience and developer contact. Use testing status initially; add only explicitly authorized test accounts. Read the requested Google policies before accepting them.
2. Create a **Web application** OAuth client named `Astra local development`.
3. Set JavaScript origin to `http://127.0.0.1:4310` and authorized redirect URI to `http://127.0.0.1:4310/auth/google/callback`.
4. Put the client ID and client secret in the ignored `.env` file under `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Set `OWNER_EMAIL` to the Google account that should own Astra. Do not paste these values into chat or the vault.
5. Enable Gmail API and Google Calendar API for the Astra project. These are Google's mailbox/calendar interfaces, not OpenAI paid model APIs. Do not enable paid Google Cloud hosting or billing merely to create the OAuth client.
6. Restart Astra. Sign in with Google, then open Connections and choose **Connect my email & calendar**. Read and grant the requested permissions yourself.
7. Perform a bounded live test with your own recipient address before contacting prospects. Verify the actual Sent message, reply synchronization, calendar event and duplicate protections.

Login scopes: `openid email profile`. The separate mailbox connection asks for Gmail read/send and calendar event/free-busy scopes. Although Google grants broad mailbox read scope, this implementation only fetches threads originated by Astra; it does not sweep the entire inbox. That code boundary is not a provider-enforced narrower OAuth scope. Google review/verification and restricted-scope requirements must be resolved before wider distribution.

## OpenClaw sign-in

The project uses the isolated launcher, never a bare global OpenClaw command:

```powershell
node scripts/openclaw.js models auth login --provider openai --agent ceo
```

Choose ChatGPT/Codex OAuth, never API-key setup. Finish the login in the actual OpenAI browser page. Tokens are saved by OpenClaw, not in your company vault. If other agents do not have a supported shared credential, their runs must remain blocked pending their own authorized setup.

## Public access is a separate gate

Before employees connect over the web: choose the host/domain, use HTTPS, remove reliance on local founder setup, set up approved employee identities, validate subscription entitlement, configure secret storage, add rate limits, access reviews, retention, backups and operational monitoring, and run live workflow acceptance. Never expose the OpenClaw operator endpoint to employees or the public.
