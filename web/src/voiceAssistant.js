export const ASSISTANT_LANGUAGES = [
  { tag: 'en-US', label: 'English' },
  { tag: 'kn-IN', label: 'Kannada' },
  { tag: 'hi-IN', label: 'Hindi' },
  { tag: 'te-IN', label: 'Telugu' },
];

export function speechRecognitionConstructor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function normalizeTranscript(value) {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().replace(/\s+/g, ' ');
}

const LOCAL_COMMANDS = {
  kn: {
    'ಸ್ಕ್ಯಾನಿಂಗ್ ಪ್ರಾರಂಭಿಸಿ': 'start', 'ಸ್ಕ್ಯಾನಿಂಗ್ ನಿಲ್ಲಿಸಿ': 'stop',
    'ಸುತ್ತಮುತ್ತಲನ್ನು ವಿವರಿಸಿ': 'describe', 'ಮತ್ತೆ ಹೇಳಿ': 'repeat',
    'ಪಠ್ಯವನ್ನು ಓದಿ': 'read-text',
  },
  hi: {
    'स्कैनिंग शुरू करें': 'start', 'स्कैनिंग बंद करें': 'stop',
    'आसपास का वर्णन करें': 'describe', 'फिर से बोलें': 'repeat',
    'इस पाठ को पढ़ें': 'read-text',
  },
  te: {
    'స్కానింగ్ ప్రారంభించు': 'start', 'స్కానింగ్ ఆపు': 'stop',
    'చుట్టూ ఏముంది': 'describe', 'మళ్లీ చెప్పు': 'repeat',
    'ఈ వచనాన్ని చదువు': 'read-text',
  },
};

export function parseAssistantCommand(transcript, languageTag = 'en-US') {
  const text = normalizeTranscript(transcript);
  const language = languageTag.split('-')[0];
  const localized = LOCAL_COMMANDS[language] || {};
  const localizedCommand = Object.entries(localized).find(([phrase]) => text.includes(normalizeTranscript(phrase)));
  if (localizedCommand) return localizedCommand[1];

  const languageChange = text.match(/\b(?:switch|change|set) language to (english|kannada|hindi|telugu)\b/);
  if (languageChange) {
    const target = { english: 'en-US', kannada: 'kn-IN', hindi: 'hi-IN', telugu: 'te-IN' }[languageChange[1]];
    return `switch-language:${target}`;
  }

  if (/\b(stop|turn off|disable) (the )?(camera|scanning|scan)\b/.test(text)) return 'stop';
  if (/\b(stop|interrupt) (speaking|voice|speech)\b/.test(text)) return 'stop-speaking';
  if (/\b(start|begin|turn on|enable) (the )?(camera|scanning|scan)\b/.test(text)) return 'start';
  if (/\b(repeat|say that again|what did you say)\b/.test(text)) return 'repeat';
  if (/\b(read|read aloud)\b/.test(text) && /\b(text|sign|writing)\b/.test(text)) return 'read-text';
  if (/\b(obstacle|nearby|close to me|path safe)\b/.test(text)) return 'obstacle';
  if (/\b(left|on my left)\b/.test(text)) return 'left';
  if (/\b(right|on my right)\b/.test(text)) return 'right';
  if (/\b(front|ahead|in front)\b/.test(text)) return 'ahead';
  if (/\b(where is it|where is that|where did it go)\b/.test(text)) return 'where';
  if (/\b(describe|surroundings|what do you see|what is around me|what is in the room|what is there|what is this|what s there|what s this|what s around me|what can you see)\b/.test(text)) return 'describe';
  return 'unknown';
}

export function detectionPosition(detection, imageWidth) {
  if (!imageWidth || !detection?.box) return 'in the camera view';
  const centerX = (detection.box.originX + detection.box.width / 2) / imageWidth;
  if (centerX < 0.38) return 'on the left side of the camera view';
  if (centerX > 0.62) return 'on the right side of the camera view';
  return 'near the center of the camera view';
}

export function summarizeDetections(detections, imageWidth, side = 'all') {
  const positioned = detections.map((detection) => ({ detection, position: detectionPosition(detection, imageWidth) }));
  const filtered = side === 'left'
    ? positioned.filter((item) => item.position.startsWith('on the left'))
    : side === 'center'
      ? positioned.filter((item) => item.position.startsWith('near the center'))
      : side === 'right'
        ? positioned.filter((item) => item.position.startsWith('on the right'))
      : positioned;
  const distinct = [];
  for (const item of filtered.sort((a, b) => b.detection.score - a.detection.score)) {
    if (!distinct.some((known) => known.detection.label === item.detection.label)) distinct.push(item);
    if (distinct.length >= 3) break;
  }
  return distinct.map(({ detection, position }) => ({
    label: detection.label,
    position,
    confidence: Math.round(detection.score * 100),
  }));
}
