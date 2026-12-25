import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';

// Keep the inference worker local-only. MediaPipe Tasks may attempt to send
// aggregate usage metrics; this worker permits model/runtime requests only to
// this app's origin and rejects every cross-origin fetch/XHR.
const nativeFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const requestUrl = typeof input === 'string' ? input : input.url;
  if (new URL(requestUrl, self.location.href).origin !== self.location.origin) {
    return Promise.reject(new TypeError('External network requests are disabled in the inference worker.'));
  }
  return nativeFetch(input, init);
};

const nativeXhrOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function open(method, url, ...options) {
  if (new URL(url, self.location.href).origin !== self.location.origin) {
    throw new DOMException('External network requests are disabled in the inference worker.', 'NetworkError');
  }
  return nativeXhrOpen.call(this, method, url, ...options);
};

let detector;
let ready = false;

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      const files = await FilesetResolver.forVisionTasks('/wasm/', true);
      detector = await ObjectDetector.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: '/models/efficientdet_lite0_int8.tflite',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        scoreThreshold: 0.45,
        maxResults: 10,
      });
      ready = true;
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (data.type === 'frame') {
    const { bitmap, timestamp } = data;
    try {
      if (!ready || !detector) return;
      const result = detector.detectForVideo(bitmap, timestamp);
      const detections = result.detections.flatMap((item) => {
        const category = item.categories[0];
        const box = item.boundingBox;
        if (!category?.categoryName || !box) return [];
        return [{
          label: category.categoryName,
          score: category.score,
          box: { originX: box.originX, originY: box.originY, width: box.width, height: box.height },
        }];
      });
      self.postMessage({ type: 'result', detections, timestamp, wallTime: data.wallTime });
    } catch (error) {
      self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      bitmap.close();
    }
  }
};
