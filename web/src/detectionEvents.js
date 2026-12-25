const STABLE_FRAMES = 3;
const FORGET_AFTER_FRAMES = 6;
const MATCH_IOU = 0.2;

function intersectionOverUnion(a, b) {
  const left = Math.max(a.originX, b.originX);
  const top = Math.max(a.originY, b.originY);
  const right = Math.min(a.originX + a.width, b.originX + b.width);
  const bottom = Math.min(a.originY + a.height, b.originY + b.height);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}

/** Emits an object event once after it has appeared in three consecutive inference frames. */
export class DetectionEventSelector {
  frame = 0;
  nextId = 1;
  tracks = [];

  update(detections) {
    this.frame += 1;
    this.tracks = this.tracks.filter((track) => this.frame - track.lastFrame < FORGET_AFTER_FRAMES);
    const usedTrackIds = new Set();
    const newEvents = [];

    for (const detection of detections) {
      let best = null;
      let bestIou = MATCH_IOU;
      for (const track of this.tracks) {
        if (track.label !== detection.label || usedTrackIds.has(track.id)) continue;
        const iou = intersectionOverUnion(track.box, detection.box);
        if (iou > bestIou) {
          best = track;
          bestIou = iou;
        }
      }

      if (best) {
        best.hits = this.frame - best.lastFrame === 1 ? best.hits + 1 : 1;
        best.box = detection.box;
        best.detection = detection;
        best.lastFrame = this.frame;
        usedTrackIds.add(best.id);
        if (!best.emitted && best.hits >= STABLE_FRAMES) {
          best.emitted = true;
          newEvents.push({ ...detection, eventId: best.id });
        }
      } else {
        const track = {
          id: this.nextId++, label: detection.label, box: detection.box,
          detection, lastFrame: this.frame, hits: 1, emitted: false,
        };
        this.tracks.push(track);
        usedTrackIds.add(track.id);
      }
    }

    return newEvents;
  }
}
