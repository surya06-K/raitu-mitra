# Demo script (about 4:30)

Record on the live site: https://raitu-mitra-theta.vercel.app

## Before recording
1. In Render > `raitu-mitra-api` > Environment, add `SIMULATE_WEATHER_FAIL` = `1`, save and wait for **Live**.
2. Open the app a minute early (the free server sleeps), register a demo account with a made-up phone number, and allow the microphone.
3. Save a diseased chilli leaf photo. If it is from the internet, say it is a sample image.
4. Rehearse once. Free Gemini limits are small, so do not rehearse repeatedly just before recording.

## Part A: weather failure on

| Time | Click / do | Say |
|---|---|---|
| 0:00 | Show **New diagnosis** | "Raitu Mitra helps farmers in Andhra Pradesh and Telangana. Showing a sick leaf is easier than describing it in English." |
| 0:20 | **Choose from gallery**, pick the leaf. Tap **తెలుగులో చెప్పండి (Speak)**, say "మిరప ఆకులు ముడుచుకుపోతున్నాయి, చిన్న పురుగులు ఉన్నాయి", tap to stop. Choose **District**, **Acres** 1. **Diagnose my crop** | "A photo and a Telugu voice note. The words I spoke are written out so I can check them." |
| 0:50 | Point at **What I understood**. Change **Acres** to 2, **Save corrections** | "Crop, disease, symptoms, confidence and severity. I can correct anything before it acts." |
| 1:10 | **Create plan**. Point at the steps and reasons | "A plan from a fixed set of tools. I can leave a step out." |
| 1:25 | **Run plan**. Open a trace entry's input and output | "One step at a time. Every call shows its input, output and time." |
| 1:45 | Point at the retry, error and replan entries | "I switched weather off on purpose. It retries once, falls back, and replans." |
| 2:05 | If the approval card appears, press **Approve and send**. Show the report | "Quantity, cost and next steps in Telugu and English. Doses here are sample data." |

**Pause recording.** In Render remove `SIMULATE_WEATHER_FAIL`, save and wait for **Live**.

## Part B: uncertainty, approval, Ask

| Time | Click / do | Say |
|---|---|---|
| 2:20 | **New**. No photo. Type "My chilli plants have a problem I do not recognise". **Diagnose my crop** | "If the camera or mic fails, typing works." |
| 2:35 | Read the question if shown. Set **Crop** Chilli, **Disease** Unknown, press **Confirm details** (or **Save corrections**) | "When unsure, it asks instead of guessing." |
| 2:50 | **Create plan**, **Run plan** | "With no verified treatment, it involves an officer." |
| 3:05 | Approval card appears | "This would share my name, phone and diagnosis. The server will not do it without my approval." |
| 3:15 | **Reject** | "I reject, so nothing is sent, and the report says so." |
| 3:30 | **History**, **Rerun**, **Create plan**, **Run plan**, **Approve and send** | "Past runs can be rerun. Approved: one escalation is recorded. In this demo it is a database record, not a message." |
| 3:50 | **Ask**. Tap **మాట్లాడండి (Speak)**, say "వరిలో యూరియా ఎప్పుడు వేయాలి?", tap to send | "Any farming question, answered in the same language. It deliberately gives no doses." |
| 4:15 | Show the README diagram | "Gemini hears, sees and writes. The server controls tools, risk and approval." |

## If something goes wrong
- Voice fails: type the note.
- Photo is misread: correct it in **What I understood**; that is why the panel exists.
- "AI service is unavailable": wait a minute and retry; check Render logs for a quota (429) message.
- No weather retry: check the flag and that Render redeployed.
