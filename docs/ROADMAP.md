# Development roadmap

## Completed: PWA inference prototype

- Added MediaPipe Tasks Vision with a bundled, pretrained EfficientDet-Lite0 int8 model and local WebAssembly assets.
- Added live camera inference, bounding boxes, confidence display, configurable user attention priorities, stable event selection, local-voice speech integration, and production offline precaching.
- Placed scanning, real-time detector output, voice controls, local connection status, and camera selection on the dashboard.
- Added a shared local speech queue and explicit browser-managed on-device recognition-pack installation controls. Local speech model installation remains unverified on physical Android devices.
- Added a disabled-by-default, explicit-consent one-frame online scene-assistance adapter contract. No backend or credentials are included.
- Added model source, Apache-2.0 attribution, hash, run instructions, and limitations.
- Detection and speech still need browser/device testing; object labels do not establish hazards.

## 0. Foundation (completed)

- Establish Android-first repository structure, a Compose launch screen, and a standalone React research dashboard shell.
- Record toolchain prerequisites, architecture boundaries, and research decisions.
- The Android app remains a skeleton; the web PWA is being used for the current detection prototype.

## 1. Android build and product decisions

- Install a supported JDK, Android Studio/SDK, and choose a Gradle wrapper/toolchain version compatible with the Android Gradle Plugin.
- Confirm target devices, minimum Android version, supported languages, and accessibility interaction needs.
- Evaluate whether the browser model or another suitable pretrained model fits a native Android implementation; review license, labels, quantisation, and target-device performance. Do not train from scratch.

## 2. Native camera and detector prototype

- Add CameraX preview and lifecycle-safe frame analysis.
- Integrate the chosen model behind a detector interface; document preprocessing and confidence/NMS settings.
- Measure latency, memory, and thermal behaviour on target phones. Validate outputs on labelled offline examples.

## 3. Hazard rules and voice

- Define typed detections and an explicit, reviewable rule table for priority, distance/context limitations, confidence, and alert cooldown.
- Unit-evaluate the pure hazard policy on curated scenarios before connecting it to the UI.
- Add offline Android TextToSpeech, concise phrases, interruption/cooldown behaviour, and user controls. Verify the selected device has a usable offline voice installed.

## 4. Local persistence and research evaluation

- Add Room only for necessary settings and consented, minimal evaluation metadata.
- Version a local export format; implement dashboard import and honest visualisation of actual run data.
- Define scenario protocol and report detection metrics, prioritisation errors, alert latency, and limitations.

## 5. Hardening and study readiness

- Test varied lighting, motion, occlusion, camera orientation, noisy environments, and failure states.
- Review privacy, accessibility, battery/thermal use, and clear uncertainty messaging with intended users.
- Consider a backend only if a specific study workflow cannot be handled with local exports.

## Current exit criteria

The browser build includes the local detector assets. Camera, inference quality, offline operation, speech output, latency, and Android installation need physical-device evaluation before research conclusions or product claims.

