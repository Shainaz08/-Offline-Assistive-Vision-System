# Architecture foundation

## Product boundaries

- Android is the primary product. Camera capture, inference, hazard ranking, and speech are designed to run on-device without network access.
- The React PWA is an active browser-based detection prototype. Android remains the primary target platform, with its native app still a separate skeleton.
- A backend is not needed for the first milestones. Keep test exports local until a concrete collaboration or synchronisation need justifies a service.

## Android module boundaries (planned)

`app` currently holds only the launch UI. As implementation grows, split source packages by responsibility before adding more modules:

- `camera`: CameraX lifecycle, frame ownership, orientation and throttling.
- `detection`: TFLite/LiteRT interpreter adapter, model metadata, preprocessing and postprocessing. Keep model assets/version and license documented. Model selection and measured device performance remain open research decisions.
- `hazard`: deterministic rules over typed detections and optional user-calibrated context; pure Kotlin and independently evaluable.
- `speech`: Android TextToSpeech setup, concise alert policy, throttling and lifecycle.
- `data`: Room entities/DAO for consented local evaluation records and settings; avoid retaining camera frames by default.
- `ui`: Compose screens and ViewModels; presentation does not own inference or ranking rules.

Expected flow: CameraX frame -> image preprocessing -> on-device detector -> typed detections -> hazard policy -> alert policy -> offline Android TTS. Keep frame work bounded and release image buffers promptly. No network permission is planned for the core app.

## Web PWA implementation

`web` is a standalone React/Vite PWA. The camera stream remains in the browser; frames are transferred as `ImageBitmap`s to a Web Worker running MediaPipe Tasks Vision. The worker loads a locally served EfficientDet-Lite0 int8 model and the package's locally served module WebAssembly. The CPU delegate runs at a 0.45 score threshold, up to ten results per frame, with inference throttled to one call per 250 ms. MediaPipe documents aggregate metrics for its Tasks APIs; the inference worker rejects cross-origin `fetch` and `XMLHttpRequest` so neither image data nor metrics leave the app. The production service worker precaches the built app, model, and required WebAssembly so these resources remain available offline after the first successful online visit.

`hazardPolicy.js` maps detected class labels to user-configured HIGH, MEDIUM, or LOW attention levels. It has no preassigned labels and does not call any detection a hazard. `detectionEvents.js` matches same-class boxes by intersection over union, requires three consecutive inference frames, and emits a stable event only once per visible track; a track is forgotten after six missed frames. The UI can opt into speech for selected priority levels. Speech uses only Web Speech API voices marked `localService`; actual voice enumeration and output still depend on the browser and device.

The PWA voice assistant is a feature-detected progressive enhancement. It checks `SpeechRecognition.available({ langs, processLocally: true })` for each selected locale and starts a single-use recognition session only after a user tap, with `recognition.processLocally = true`. When supported, the user can explicitly ask the browser to install a missing speech pack; no pack is installed automatically, and recognition never falls back to a server. Output voice availability is checked separately. Assistant responses, screen guidance, and event announcements share one bounded local speech queue. Conversation actions read current detector state and bounding boxes; positions are relative to the camera image, not physical distance or the user's route. Browser support and local packs are uneven, so native Android speech remains the more reliable product path.

### Bundled offline speech evaluation

No bundled ASR engine is included. The browser-managed on-device API avoids adding a second runtime and exposes explicit local-only availability, but it depends on browser/device support and an installed speech pack. A bundled Vosk path is technically possible, but the vendor's own small mobile models are roughly 36-58 MB each for English (US/Indian), Hindi, and Telugu, and the vendor reports about 300 MB runtime memory; the listed Telugu small model reports 87.9% word error rate on Fleurs, which is not acceptable evidence for safety-relevant commands without a project-specific evaluation. Its catalogue did not list Kannada at the time of this audit. [Vosk model catalogue](https://alphacephei.com/vosk/models). The sherpa-onnx WASM ASR example includes a 199 MB data bundle and 10 MB WASM binary, before deployment-specific model choice. [sherpa-onnx WASM build](https://github.com/k2-fsa/sherpa/blob/master/docs/source/onnx/wasm/build.rst). Neither package was installed or downloaded. Current recommendation: keep browser-managed local recognition opt-in, collect command accuracy on target phones, and evaluate one bundled command grammar only if platform recognition remains unusable.

### Optional online scene assistance

The default build has no backend configured. `VITE_SCENE_ASSISTANCE_ENDPOINT` is a public endpoint URL, never a provider secret. After the user sees an inline confirmation and chooses **Send this frame once**, the app captures one preview frame and POSTs it with the typed question. It sends no profile or history and never streams video. The adapter expects `{ "description": "..." }`; server-side credentials, retention, CORS, and provider controls belong to the configured backend. Failure is shown as failure. This feature is disabled offline and does not participate in the object-detection, event-selection, or basic voice-command flow.

## Detection model review

The current web detector receives browser camera frames through `createImageBitmap(video)` and transfers one at a time to the MediaPipe worker. It runs the bundled 320 × 320 int8 EfficientDet-Lite0 with CPU delegate, threshold 0.45, up to ten results, and an inference interval of 250 ms. MediaPipe Tasks handles model input preprocessing. Camera capture leaves resolution to browser defaults. The SVG overlay uses the detector's source-frame dimensions with `preserveAspectRatio="xMidYMid slice"`, matching the preview's cover crop in the current layout. Event selection requires three successive matching frames; tracks expire after six missed inference frames. We have no representative labelled test set or phone timing results, so poor recognition and actual latency cannot be diagnosed from source inspection alone. Lowering thresholds or changing capture size could increase false positives, latency, or thermal load; no unmeasured detection tuning was made.

Google's published CPU/Pixel 4 figures provide candidates for a later target-device comparison, not predictions for this PWA: EfficientDet-Lite0 is about 4.4 MB, 25.69 COCO mAP and 37 ms; Lite1 about 5.8 MB, 30.55 mAP and 49 ms; Lite2 about 7.2 MB, 33.97 mAP and 69 ms. These model-family variants use the same COCO label set and Apache 2.0 licensing. Lite1 is a reasonable benchmark candidate; keep the bundled Lite0 until representative phone accuracy, latency, memory, and battery evaluation shows Lite1 is a better tradeoff. No replacement model was downloaded.

The PWA stores preferences and user priority rules in local storage. It does not persist camera frames or detection histories between sessions. The Android app is a separate native skeleton; there is no local export contract or backend yet. Do not treat COCO labels, confidence, or user-assigned attention priority as a measured safety judgement.

## Evaluation and privacy

Record model identifier/version, thresholds, device, scenario label, and timing for repeatable experiments. Establish consent and retention rules before storing samples. Evaluate detection quality and hazard-ranking/alert usefulness separately; a detection label alone does not establish that an object is dangerous.

