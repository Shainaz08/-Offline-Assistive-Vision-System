# Setup and testing

## First use and local profile

Run the app using the steps below, then choose **Create local profile** and enter a name plus a 10-digit Indian mobile number, or select **Continue as guest (offline)**. Profile setup proceeds to a labelled **DEMO OTP MODE** screen. The fixed prototype code is `246810`; this check runs locally only. No SMS, account server, or real phone verification is involved. The code is held in memory only and never saved or logged. The app saves only the entered full name and `+91` mobile number in this browser's local storage. Use **Log out** to remove that profile and clear session activity; accessibility and detection preferences remain on the device. Choosing guest mode requires no stored profile.

The activity screen contains stable object events from the current in-memory session only. It does not persist activity or camera images. Camera and model access remain independent of profile or internet; normal offline use still requires the service worker/model/runtime to have been cached once.

The UI provides labelled inputs and controls, keyboard focus cues, high-contrast and larger-text options, reduced motion, and optional screen guidance through a browser voice listed as local. Screen-reader behavior and voice output should be checked on each target device.

## Run the React PWA

The browser runtime and pretrained model are local project assets. The model is approximately 4.6 MB and is already bundled at `web/public/models/efficientdet_lite0_int8.tflite`; its source, license, and checksum are documented in `web/public/models/NOTICE.md`. The pinned runtime's module WebAssembly is about 14.7 MB uncompressed (about 4.2 MB gzip). The app does not request a model or runtime from a CDN. The build copies the MediaPipe WebAssembly files from the pinned npm package into `dist/`.

From a terminal:

```powershell
cd web
npm ci
npm run dev
```

Open `http://localhost:5173/`. Vite uses localhost, which is a secure context for camera access. To test the production service worker and offline cache, use a production preview instead:

```powershell
npm run build
npm run preview
```

Open `http://localhost:4173/`, allow the service worker to finish installing and precaching its shell, model, and WebAssembly, then reload once. In browser developer tools, confirm the active service worker and cached requests. With network set to offline, reload and enable the camera; inference can continue from the cached assets if browser camera permission and a camera are available. `http://localhost:4173/offline.html` shows the dedicated fallback page.

On a deployed site, the first visit needs a connection to the site to retrieve and cache the app, model, and runtime. The repository already contains the model, but it is fetched from the deployed app origin during initial precaching. Browser speech packs are separate and are not bundled with the PWA.

## Test detection, priorities, events, and speech

1. From the main dashboard, select **Start Scanning** and grant camera access. The preview, current labels, voice controls, and status are on that same screen. The UI should move from model loading to **Detecting locally**. The phone/computer may take a few seconds to initialize the local runtime.
2. Place common COCO objects in view. Inspect the real model labels, confidence values, and boxes. No sample or placeholder detections are shown.
3. Use **Priority rules** to assign a level to a detected class. All classes start with **No priority**. A priority is an attention setting you choose; the app does not infer that an object is hazardous.
4. A stable object event is emitted after that class/box match is seen across three consecutive inference frames. It is not re-emitted while the tracked object stays visible; the tracker forgets it after six missed frames.
5. In the dashboard voice controls, confirm the selected language has a browser-reported local output voice and enable **Speak stable object descriptions**. A new label must remain present for three inference frames before it is announced once. The assistant describes supported detector labels with approximate camera-image position; it does not report distance or hazard. Use **Repeat last description** or **Stop speaking** as needed.
6. In **Voice Assistance**, optionally enable **Speak new priority events** and assign HIGH, MEDIUM, or LOW attention levels in Settings. These are user-set attention labels, not hazard judgements. Priority announcements are ordered ahead of neutral object descriptions.
7. Turn the camera off with **Stop Scanning** when finished.

## Test the PWA voice assistant

Voice recognition uses the Web Speech API only when the browser implements on-device `SpeechRecognition.available()` and confirms the selected language is installed. Each recognition instance sets and verifies `processLocally = true`; there is no remote recognition fallback. The app checks English (`en-US`), Kannada (`kn-IN`), Hindi (`hi-IN`), and Telugu (`te-IN`) separately. Recognition availability is separate from local text-to-speech voice availability. If the selected pack is `downloadable` and the browser exposes `SpeechRecognition.install()`, an explicit install button is offered. The app never installs packs automatically; an install requires the user to be online and press that button. These are browser-managed downloads; their size and availability vary by browser and device.

1. Open the app in a supported secure context (localhost/HTTPS) and go to the dashboard. Wait for the local speech availability checks and local voice list to finish.
2. Select a language enabled as offline-input-ready. If it is downloadable, explicitly press **Install [language] offline speech pack**, wait for the browser check to return available, then retry. Unsupported recognition languages remain disabled. Output speech is independently available only when the browser lists a matching local voice; otherwise spoken output is unavailable while recognition and on-screen responses can still work.
3. Tap **Tap to speak** and grant microphone permission when prompted. Test “Describe my surroundings,” “What is on my left?”, “What is in front of me?”, “Is there an obstacle nearby?”, “Read this text,” “Repeat that,” “Start scanning,” “Stop scanning,” and “Stop speaking.” The English examples are the most complete phrase set; Kannada, Hindi, and Telugu currently have a smaller allowlist of translated command phrases.
4. Verify the transcript and response appear in the conversation area. The model is the only source of object labels. Replies and COCO labels are currently English even when another input locale is selected. “Read this text” must report that OCR is not implemented. Obstacle questions must report that the detector cannot measure proximity or establish path safety.
5. Test the **Stop listening** and **Stop speaking** controls. Deny microphone permission and verify the explicit error. Use browser developer tools' offline mode after the PWA assets and browser language pack have been cached/installed, then retry a supported local language.

The optional pack-install control is only for language resources managed by the browser; it is opt-in and may require internet. Real microphone, offline recognition, voice output, and multilingual command accuracy have not been verified on target Android Chrome devices. A browser that implements only the traditional Web Speech API can send audio to its service; this app does not use that path.

## Optional online scene assistance

The UI is disabled until `VITE_SCENE_ASSISTANCE_ENDPOINT` is configured. Copy `web/.env.example` to `web/.env.local`, set an HTTPS endpoint, and restart Vite or rebuild. Do not put provider API keys in Vite environment variables or frontend code. The backend owns provider credentials, CORS, abuse controls, and its own image-retention policy.

When scanning is active and the browser reports online, the user can open the confirmation panel, review/edit a question, and explicitly press **Send this frame once**. The app captures a single JPEG from the current preview (longest side at most 1280 px) and POSTs multipart fields `image` and `question`; no profile, detection history, or video is included. The backend must return JSON `{ "description": "..." }`. A failed or invalid response is reported as an error rather than invented. The returned description is shown and queued for an installed local voice when one is available. The receiving service controls whether it retains the image; the app cannot guarantee backend retention behavior.

## Install and test on Android Chrome

Use a USB-connected Android phone with USB debugging and Android platform tools available. From `web/`, run `npm run build`, then `npm run preview -- --host 127.0.0.1`. In another terminal run:

```powershell
adb reverse tcp:4173 tcp:4173
```

On the phone, open Chrome at `http://localhost:4173/`, wait for service-worker precaching to finish, and use Chrome's menu to select **Install app** or **Add to Home screen**. Open the installed PWA once, then test camera inference and speech. After the initial load, enable airplane mode and retry camera inference; voice output requires a locally installed speech voice. A LAN IP over plain HTTP is not a secure context; use a trusted HTTPS origin if USB localhost forwarding is unavailable.

## Current implementation boundaries

- The MediaPipe Tasks Vision runtime and model perform local browser inference. No backend is included. The optional single-frame scene adapter is disabled unless explicitly configured and separately confirmed per image.
- MediaPipe documents aggregate Tasks usage metrics. The inference worker blocks cross-origin fetch and XHR requests; camera frames, detections, and SDK metrics are not sent to another origin by this integration.
- EfficientDet-Lite0 is trained on COCO and can mislabel objects. A confidence score is not a calibrated measure of safety.
- Inference uses the CPU delegate, a 0.45 score threshold, at most ten results, and a 250 ms frame interval. Performance and heat depend on the device.
- The detector has no distance/depth, direction, motion, or collision estimation. User-configured priority is not a hazard judgement.
- New events are deduplicated using class and box overlap. This lightweight tracker can merge crossing objects or create a new event after a long occlusion; it is not a persistent identity tracker.
- Browser speech uses only a voice for which `localService` is true. Voice listing does not itself prove that audio output is audible or works offline; test it on-device.
- Browser speech recognition is opt-in per tap and strictly requests on-device processing. Recognition is disabled if the browser cannot verify a locally installed language pack. This check and pack availability are not consistent across browsers.
- Optional browser speech-pack installation occurs only after the user presses the explicit install control; it requires internet and is not part of the offline detector assets.
- Detection, offline inference, browser speech, installability, latency, thermal impact, and accessibility still require testing on target Android devices and browsers.

## Native Android Stage 1

The Android app now includes a Compose interface, CameraX preview, permission prompts, Android on-device speech input, offline-only TextToSpeech selection, and allowlisted voice commands. Stage 1 does **not** include an object detector or cloud scene descriptions. “Describe surroundings” clearly reports this limit; no detection result is simulated.

### Build prerequisites

The repository currently has no Gradle wrapper. The inspected environment also has no Java/JDK, Gradle, Android Studio, or Android SDK configured, so an Android build could not be run here. To build without changing the PWA:

1. Install Android Studio with its bundled JDK 17, or install a standalone JDK 17 and configure `JAVA_HOME`.
2. Install Gradle 8.11.1 (or create a wrapper for that version after Gradle is available). The project uses Android Gradle Plugin 8.9.2.
3. In Android Studio SDK Manager, install Android SDK Platform 35 and Android SDK Build Tools 35.0.0. `adb`/platform-tools are needed for a connected-device test, not for source editing.
4. Open the repository root in Android Studio and allow Gradle sync to resolve the declared Compose and CameraX artifacts. No speech or AI models are bundled or downloaded by this project setup.
5. Run the `:app:assembleDebug` Gradle task. Then install on an Android device to test permission prompts, preview, installed offline speech languages, and TTS voices.

The app checks Android's on-device recognizer availability and, on API 33+, the installed on-device language inventory. It does not request speech model downloads and will not fall back to online recognition. On Android 12/12L and earlier, installed speech languages cannot be enumerated through this implementation, so voice command languages remain disabled rather than being assumed offline-ready. The picker also requires a matching Android TTS voice that does not require a network connection and is not marked as awaiting installation.

### Device test checklist

- Grant and deny camera permission; verify the preview starts only after permission and denial is clearly reported.
- Grant and deny microphone permission; confirm voice input starts only after the user taps the large assistant button.
- Verify only locally installed speech input and output languages are enabled. Test each enabled language's four allowlisted commands: start scanning, stop scanning, describe surroundings, and repeat last response.
- Disable network access and verify recognition is still explicitly on-device and spoken output uses a non-network voice. The app never silently switches to a cloud recognizer.
- Verify the camera preview works offline. Detection is not expected in Stage 1 because no model is bundled.

These device behaviors have not yet been tested. Camera, microphone, language-pack status, recognition accuracy, voice output, and accessibility need target-device verification.
