# Demo script (about 4:20)

Button and field names below are TODO(verify): check them against the built UI and rehearse once.

## Before recording
- Record against a local setup, because the weather failure needs a server restart. Show the deployed link at the end.
- Start the server with `SIMULATE_WEATHER_FAIL=1` (for example `SIMULATE_WEATHER_FAIL=1 npm run dev`, TODO(verify) script name). Start the client.
- Register a demo account (use a made-up phone number) and stay logged in.
- Have a clear chilli or paddy diseased-leaf photo ready (one you may use).
- Use Chrome and allow the microphone.
- Keep a second terminal ready for the restart.

## Part A: server with weather failure on

| Time | Click / do | Say |
|---|---|---|
| 0:00 | Show the New Diagnosis screen | "Raitu Mitra helps farmers in AP and Telangana. Showing a sick leaf is easier than describing it, especially when help is in English." |
| 0:20 | **Choose photo**, select the leaf. Click the **mic**, say "ఆకులపై మచ్చలు ఉన్నాయి" ("there are spots on the leaves"). Pick **District**, enter **Acres** 1. Click **Diagnose** | "A photo, a Telugu voice note, district and farm size." |
| 0:45 | Point at the **Understood** panel. Change **Acres** to 2, click **Confirm** | "This is what the agent understood, with confidence and severity. I can correct anything before it acts." |
| 1:05 | Click **Make plan**. Point at tools, reasons, risk | "It plans using a fixed set of tools. I can untick a step." |
| 1:20 | Click **Run**. Open the trace entry for `lookup_treatment` | "One step at a time. Every call shows its input, output and time." |
| 1:40 | Point at `get_spray_window`: retry, error, replan entries | "I switched weather off on purpose. It retries once, falls back to 'weather unavailable', and replans the rest." |
| 2:05 | Show the dosage output and report | "It still calculates quantity and cost, and the report in Telugu and English says the weather could not be checked. Doses here are sample data." |

## Cut: restart the server without the flag
Stop the server, run `npm run dev` with `SIMULATE_WEATHER_FAIL` unset (also remove it from `.env`). Refresh the browser.

## Part B: text fallback and approval

| Time | Click / do | Say |
|---|---|---|
| 2:20 | **New Diagnosis**. No photo. Type "My chilli plants have a problem I don't recognise". Pick district, acres 1, click **Diagnose** | "If the camera or voice fails, typing works." |
| 2:35 | Read the clarifying question if shown. In **Understood**, set crop `chilli`, disease `unknown`, click **Confirm** | "When unsure, it asks instead of guessing." |
| 2:50 | **Make plan**, **Run** | "There is no verified treatment, so it must involve an officer." |
| 3:05 | Run pauses on the **approval card** | "This shares my phone number and diagnosis, so the server will not run it without my approval." |
| 3:20 | Click **Approve**. Show `notify_agri_officer` output with `status: sent` | "Approved: one escalation is recorded. In this demo it is a database record, not a message." |
| 3:35 | Show the report and the spray window | "What was done, and what I still need to do. Weather works now." |
| 3:45 | **History**, open the run, click **Rerun**, then **Make plan**, **Run**, and on the card click **Reject** | "Past runs can be rerun. If I reject, nothing is sent and the report says so." |

## Close

| Time | Click / do | Say |
|---|---|---|
| 4:05 | Show the README diagram, then the deployed link (https://raitu-mitra-theta.vercel.app) | "Gemini understands, plans and reports. The server controls tools, risk and approval. Next step: verified agronomy data with local universities." |

## If something goes wrong
- Voice does not transcribe: type the note.
- Photo is misread: correct it in the Understood panel and say that is why the panel exists.
- No approval card: confirm the disease is `unknown`.
- Weather does not fail: check the flag and restart the server.
