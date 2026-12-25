# Offline Assistive Vision System

An Android-first research project currently advancing a mobile-first React PWA. The PWA runs its core pretrained object detection locally. An optional, consent-gated single-frame scene-assistance adapter can call a separately configured backend; no backend is included or enabled by default.

## Current PWA features

- Welcome flow, local profile setup, a clearly labelled fixed DEMO OTP, guest access, dashboard, settings, session activity, and logout.
- Local profile stores only a full name and Indian mobile number on this device. The demo OTP remains in memory, is never stored or logged, and is not sent by SMS. This is not real authentication; guest mode avoids profile entry entirely.
- Accessible controls include large touch targets, keyboard focus indicators, labelled forms and status, adjustable text size and contrast, reduced motion, and optional locally voiced screen guidance.
- The dashboard keeps the camera preview, live detector results, camera/model status, connection status, and voice controls together. Camera permission is requested only after the user selects **Start Scanning**.
- EfficientDet-Lite0 int8 object detection runs locally on live camera frames through MediaPipe Tasks Vision.
- Detected labels, model confidence scores, and bounding boxes are shown.
- User-configured HIGH, MEDIUM, and LOW attention priorities are separate from model labels; no categories are prioritized by default.
- Stable object events require three consecutive inference frames and are not repeatedly announced while the same tracked object remains visible. The dashboard can speak a concise description of each new stable label once, with approximate camera-image position; this is an object description, not a hazard warning.
- User-assigned attention levels sort or label announcements only when the matching priority setting is enabled. Unprioritized labels are described neutrally. Browser speech output is used only with a voice reported as local.
- The PWA provides a tap-to-speak assistant where supported. It checks browser on-device recognition availability for English, Kannada, Hindi, and Telugu, sets and verifies `processLocally`, and never falls back to online recognition. Speech input availability is separate from local text-to-speech availability; without a matching local output voice, responses remain visible as text.
- Voice commands can start/stop scanning, describe current detector labels, answer left/center/right view queries, repeat a response, and stop speech. Descriptions use current EfficientDet detections and image-relative box positions only. OCR is not implemented; distance, hazard proximity, collision risk, and route safety are not inferred.
- The service worker caches the application, model, and inference WebAssembly for offline visits after initial setup.
- Rear/front camera preference is configurable where the browser supports it. Online/offline status is shown separately from the on-device detector state.
- Optional advanced scene assistance is disabled until `VITE_SCENE_ASSISTANCE_ENDPOINT` is configured. A request sends one resized still JPEG and the user's scene question only after a per-request confirmation. API secrets must remain on that backend; camera video, profile details, and detection history are never included.
- The inference worker allows same-origin model/runtime requests only; cross-origin fetch and XHR calls, including SDK metrics, are blocked.
- Accessibility preferences and priority rules persist in local storage.
- Object activity history stays in memory for the current session; camera frames and images are not saved. Logout clears the profile and session events, while device preferences remain.
- All spoken responses, screen guidance, and detection announcements use one local speech queue. Recent voice conversation stays in memory only. The browser may recognize a selected supported locale, but command responses and COCO labels are currently English; a fully localized interface and OCR are not implemented.

## Run the PWA

See [docs/SETUP.md](docs/SETUP.md) for prerequisites and exact desktop and Android Chrome testing steps. In short, from `web/`, run `npm ci` once and then `npm run dev`. Use localhost or HTTPS for camera access.

For the onboarding prototype, choose **Create local profile**, enter a name and 10-digit Indian mobile number, and enter demo code `246810` on the labelled DEMO OTP screen. No SMS is sent. Or choose **Continue as guest (offline)** to use the app without a profile.

## Model and limitations

The bundled model is the pretrained 320 × 320 EfficientDet-Lite0 int8 detector. Source, license, and SHA-256 are recorded in [web/public/models/NOTICE.md](web/public/models/NOTICE.md). It recognizes COCO object categories; those labels are not hazard judgements. The prototype has no distance/depth estimation, collision reasoning, custom training, or claim of safety. Browser recognition support and local language packs vary. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/ROADMAP.md](docs/ROADMAP.md), and [docs/SETUP.md](docs/SETUP.md).

## Optional scene-assistance backend

The adapter sends `multipart/form-data` with fields `image` (one JPEG still, max 1280 pixels on its longest side) and `question`, and expects JSON `{ "description": "..." }`. Configure the HTTPS endpoint in a local `web/.env.local` file using `VITE_SCENE_ASSISTANCE_ENDPOINT`; `web/.env.example` shows the key name. This endpoint is public configuration, not a secret. Keep provider credentials and image-retention controls on the backend. No backend or provider credentials are included, and the feature remains disabled until an endpoint is configured. Each image is sent only after the user reviews the request and presses **Send this frame once**.

## Native Android Stage 1

The Android app now has an accessible Compose screen, CameraX preview, runtime camera/microphone permission handling, tap-to-speak commands through Android's on-device speech recognizer, and TextToSpeech restricted to installed non-network voices. English, Kannada, Telugu, and Hindi are offered only when Android reports installed offline recognition support and a matching offline TTS voice. Commands start/stop camera preview, report that scene description is unavailable until a detector is added, and repeat the last response. No AI model, cloud service, or online speech fallback is included in this stage.

The Android build has not been verified in this environment: Java/JDK, Gradle, Android Studio, and Android SDK are not installed or configured. See [docs/SETUP.md](docs/SETUP.md) for the exact prerequisites and device checks.
