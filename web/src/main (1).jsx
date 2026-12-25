import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DetectionEventSelector } from './detectionEvents.js';
import { PRIORITY_LEVELS, priorityFor, priorityRank } from './hazardPolicy.js';
import { ASSISTANT_LANGUAGES, detectionPosition, parseAssistantCommand, speechRecognitionConstructor, summarizeDetections } from './voiceAssistant.js';
import './style.css';

const DEMO_OTP = '246810';
const PROFILE_KEY = 'oav.localProfile.v1';
const SCENE_ASSISTANCE_ENDPOINT = (import.meta.env.VITE_SCENE_ASSISTANCE_ENDPOINT || '').trim();

function isSafeSceneEndpoint(endpoint) {
  if (!endpoint) return false;
  try {
    const url = new URL(endpoint, window.location.origin);
    const transportIsSecure = url.protocol === 'https:' || (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'));
    return transportIsSecure && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

const readPreference = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
};

const writePreference = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

const readStoredProfile = () => readPreference(PROFILE_KEY, null);

const SCREEN_GUIDANCE = {
  dashboard: 'Home. Start scanning, use voice assistance, open settings, or review activity history.',
  detection: 'Object detection. Camera access starts only when you press Start Scanning.',
  voice: 'Voice assistance. Choose local voice alerts and test the voice on this device.',
  settings: 'Settings. Adjust text size, contrast, motion, priority rules, and voice guidance.',
  activity: 'Activity history. This session only; no camera images are stored.',
};

function PriorityRulesPanel({ labels, rules, onChange }) {
  return (
    <section className="settings-card" aria-labelledby="priority-title">
      <p className="eyebrow">ATTENTION LEVELS</p><h2 id="priority-title">Priority rules</h2>
      <p className="panel-copy">Assign levels only when useful for your study scenario. No labels are prioritized by default.</p>
      {labels.length === 0
        ? <p className="empty-results">Detected labels will appear here for configuration.</p>
        : labels.map((label) => <label className="priority-setting" key={label}>
          <span>{label}</span>
          <select value={rules[label] || 'NONE'} onChange={(event) => onChange(label, event.target.value)} aria-label={`Priority level for ${label}`}>
            {PRIORITY_LEVELS.map((level) => <option value={level} key={level}>{level === 'NONE' ? 'No priority' : level}</option>)}
          </select>
        </label>)}
      <p className="priority-note">These are user-set attention levels, not a judgement that an object is dangerous. The detector does not infer distance, motion, or collision risk.</p>
    </section>
  );
}

function VoiceAlertPanel({ preferences, onPreferencesChange, onTogglePriority, localVoices, voiceStatus, onTestVoice }) {
  return (
    <section className="settings-card" aria-labelledby="voice-title">
      <p className="eyebrow">VOICE ASSISTANCE</p><h2 id="voice-title">{localVoices.length > 0 ? 'Local voice listed' : 'Voice unavailable offline'}</h2>
      <p className="panel-copy">{voiceStatus}. Spoken alerts use only voices the browser marks as local. No SMS, audio, or voice data is sent.</p>
      <label className="setting-row"><span><strong>Speak new priority events</strong><small>Only stable new detections you assigned a priority</small></span><input type="checkbox" checked={preferences.enabled} disabled={localVoices.length === 0} onChange={(event) => onPreferencesChange((current) => ({ ...current, enabled: event.target.checked }))} /></label>
      <p className="voice-level-title">Announce selected levels</p>
      <div className="voice-levels">{['HIGH', 'MEDIUM', 'LOW'].map((level) => <label key={level}><input type="checkbox" checked={preferences.priorities.includes(level)} onChange={() => onTogglePriority(level)} />{level}</label>)}</div>
      <button className="button button-secondary voice-test" onClick={onTestVoice} disabled={localVoices.length === 0}>Test local voice</button>
    </section>
  );
}

function VoiceAssistantPanel({ status, language, setLanguage, availability, localVoices, conversation, listening, speaking, onListen, onStopListening, onStopSpeaking, onRepeat, lastResponse, speakDetections, setSpeakDetections, onInstallLanguage, installingLanguage, online }) {
  const Recognition = speechRecognitionConstructor();
  const canInstallLanguage = Boolean(Recognition && typeof Recognition.install === 'function' && availability[language] === 'downloadable');
  const outputAvailable = localVoices.some((voice) => voice.lang?.toLowerCase().split('-')[0] === language.split('-')[0]);
  const recognitionSupported = Object.values(availability).includes('available');
  const statusDescription = !speechRecognitionConstructor()
    ? 'This browser has no speech recognition interface.'
    : !recognitionSupported
      ? 'No installed on-device speech language has been verified in this browser. Online recognition is never used.'
      : outputAvailable
        ? 'Speech input is restricted to installed on-device language packs. Output uses a browser-listed local voice.'
        : 'Speech input is checked independently. No local output voice is listed for this language; text responses remain available.';

  return (
    <section className="assistant-panel" aria-labelledby="assistant-panel-title">
      <div className="assistant-panel-heading"><div><p className="eyebrow">ON-DEVICE VOICE ASSISTANT</p><h2 id="assistant-panel-title">Speak naturally</h2></div><span className={`assistant-state ${listening ? 'assistant-listening' : speaking ? 'assistant-speaking' : ''}`} aria-live="polite">{listening ? 'Listening' : speaking ? 'Speaking' : 'Ready'}</span></div>
      <label className="assistant-language"><span>Voice command language</span><select value={language} disabled={installingLanguage} onChange={(event) => setLanguage(event.target.value)} aria-label="Voice command language">
        {ASSISTANT_LANGUAGES.map((item) => {
          const installable = availability[item.tag] === 'downloadable' && Recognition && typeof Recognition.install === 'function';
          const ready = availability[item.tag] === 'available' || installable;
          const state = availability[item.tag] === 'checking' ? 'checking offline input' : availability[item.tag] === 'available' ? 'offline input ready' : installable ? 'offline pack available to install' : 'offline input unavailable';
          return <option value={item.tag} key={item.tag} disabled={!ready}>{item.label} — {state}</option>;
        })}
      </select></label>
      <button className="button assistant-mic" onClick={listening ? onStopListening : onListen} aria-label={listening ? 'Stop listening for voice command' : 'Start offline voice assistant. Tap and speak a command.'}>
        <span className="assistant-mic-symbol" aria-hidden="true">{listening ? '■' : <svg viewBox="0 0 24 24" focusable="false"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.93V21h2v-3.07A7 7 0 0 0 19 11h-2Z" /></svg>}</span><span>{listening ? 'Stop listening' : 'Tap to speak'}</span>
      </button>
      <div className="assistant-controls"><button className="button button-secondary" onClick={onStopSpeaking}>Stop speaking</button><p className="assistant-status" role="status" aria-live="polite">{status}</p></div>
      {canInstallLanguage && <button className="button button-secondary" onClick={onInstallLanguage} disabled={installingLanguage || !online}>Install {ASSISTANT_LANGUAGES.find((item) => item.tag === language)?.label || language} offline speech pack</button>}
      {canInstallLanguage && !online && <p className="privacy-note">Connect to the internet to install the browser-managed speech pack. Existing offline features are unaffected.</p>}
      {availability[language] === 'downloadable' && !Recognition?.install && <p className="privacy-note">This browser cannot install the on-device language pack from this app. Recognition remains unavailable.</p>}
      <div className="assistant-quick-controls"><button className="button button-secondary" onClick={onRepeat} disabled={!lastResponse}>Repeat last description</button></div>
      <label className="setting-row assistant-speak-setting"><span><strong>Speak stable object descriptions</strong><small>Announce each newly stable detector label once; object labels do not indicate danger</small></span><input type="checkbox" checked={speakDetections} disabled={!outputAvailable} onChange={(event) => setSpeakDetections(event.target.checked)} /></label>
      <p className="assistant-privacy">{statusDescription} Recognition is local-only. The app never downloads a speech pack automatically; when supported, you may choose the explicit install button while online.</p>
      <p className="assistant-examples"><strong>Try:</strong> “Start scanning,” “Stop scanning,” “Describe my surroundings,” “Repeat,” “Stop speaking,” or “Switch language to English.”</p>
      <div className="assistant-conversation" aria-label="Recent conversation" aria-live="polite" aria-relevant="additions">
        {conversation.length === 0 ? <p className="empty-results">Your recent spoken commands and responses will appear here.</p> : conversation.slice(-6).map((turn) => <p className={`conversation-${turn.role}`} key={turn.id}><strong>{turn.role === 'assistant' ? 'Assistant' : 'You'}:</strong> {turn.text}</p>)}
      </div>
    </section>
  );
}

function AccessibilityPanel({ largeText, setLargeText, reduceMotion, setReduceMotion, highContrast, setHighContrast, voiceGuidance, setVoiceGuidance, localVoices }) {
  return (
    <section className="settings-card" aria-labelledby="accessibility-title">
      <p className="eyebrow">DISPLAY &amp; ACCESS</p><h2 id="accessibility-title">Accessibility preferences</h2>
      <label className="setting-row"><span><strong>Larger text</strong><small>Make interface text easier to read</small></span><input type="checkbox" checked={largeText} onChange={(event) => setLargeText(event.target.checked)} /></label>
      <label className="setting-row"><span><strong>High contrast</strong><small>Strengthen text and control contrast</small></span><input type="checkbox" checked={highContrast} onChange={(event) => setHighContrast(event.target.checked)} /></label>
      <label className="setting-row"><span><strong>Reduce motion</strong><small>Limit interface transitions</small></span><input type="checkbox" checked={reduceMotion} onChange={(event) => setReduceMotion(event.target.checked)} /></label>
      <label className="setting-row"><span><strong>Read screen guidance aloud</strong><small>{localVoices.length > 0 ? 'Uses a local browser voice when a page opens' : 'Requires a local browser voice'}</small></span><input type="checkbox" checked={voiceGuidance} disabled={localVoices.length === 0} onChange={(event) => setVoiceGuidance(event.target.checked)} /></label>
    </section>
  );
}

function App() {
  const videoRef = useRef(null);
  const sceneConsentRef = useRef(null);
  const sceneConsentTriggerRef = useRef(null);
  const sceneConsentWasOpenRef = useRef(false);
  const streamRef = useRef(null);
  const workerRef = useRef(null);
  const rafRef = useRef(0);
  const busyRef = useRef(false);
  const eventSelectorRef = useRef(new DetectionEventSelector());
  const voiceListRef = useRef([]);
  const voiceQueueRef = useRef([]);
  const speakingRef = useRef(false);
  const speechGenerationRef = useRef(0);
  const queueSpeechRef = useRef(null);
  const pumpSpeechRef = useRef(null);
  const assistantLanguageRef = useRef(null);
  const speakDetectionsRef = useRef(true);
  const cameraStartingRef = useRef(false);
  const cameraRequestIdRef = useRef(0);
  const recognitionRef = useRef(null);
  const detectionsRef = useRef([]);
  const cameraOnRef = useRef(false);
  const modelStatusRef = useRef('Model not loaded');
  const modelErrorRef = useRef('');
  const lastMentionedLabelRef = useRef('');
  const priorityRulesRef = useRef({});
  const voicePreferencesRef = useRef({ enabled: false, priorities: ['HIGH'] });

  const [cameraStatus, setCameraStatus] = useState('Camera is off');
  const [cameraError, setCameraError] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState(() => readPreference('cameraFacingMode', 'environment'));
  const [modelStatus, setModelStatus] = useState('Model not loaded');
  const [modelError, setModelError] = useState('');
  const [detections, setDetections] = useState([]);
  const [objectEvents, setObjectEvents] = useState([]);
  const [largeText, setLargeText] = useState(() => readPreference('largeText', false));
  const [reduceMotion, setReduceMotion] = useState(() => readPreference('reduceMotion', false));
  const [priorityRules, setPriorityRules] = useState(() => readPreference('priorityRules', {}));
  const [voicePreferences, setVoicePreferences] = useState(() => readPreference('voicePreferences', { enabled: false, priorities: ['HIGH'] }));
  const [speakDetections, setSpeakDetections] = useState(() => readPreference('speakDetections', true));
  const [localVoices, setLocalVoices] = useState([]);
  const [assistantLanguage, setAssistantLanguage] = useState(() => readPreference('assistantLanguage', 'en-US'));
  const [speechAvailability, setSpeechAvailability] = useState(() => Object.fromEntries(ASSISTANT_LANGUAGES.map(({ tag }) => [tag, 'checking'])));
  const [assistantStatus, setAssistantStatus] = useState('Checking local speech support…');
  const [assistantListening, setAssistantListening] = useState(false);
  const [installingLanguage, setInstallingLanguage] = useState(false);
  const [assistantSpeaking, setAssistantSpeaking] = useState(false);
  const [conversation, setConversation] = useState([]);
  const [lastAssistantResponse, setLastAssistantResponse] = useState('');
  const [lastDescription, setLastDescription] = useState('');
  const [profile, setProfile] = useState(() => readStoredProfile());
  const [guestMode, setGuestMode] = useState(false);
  const [screen, setScreen] = useState(() => (readStoredProfile() ? 'dashboard' : 'welcome'));
  const [authMode, setAuthMode] = useState('register');
  const [fullNameInput, setFullNameInput] = useState('');
  const [mobileInput, setMobileInput] = useState('');
  const [pendingProfile, setPendingProfile] = useState(null);
  const [otpInput, setOtpInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const [highContrast, setHighContrast] = useState(() => readPreference('highContrast', false));
  const [voiceGuidance, setVoiceGuidance] = useState(() => readPreference('voiceGuidance', false));
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [sceneConsentOpen, setSceneConsentOpen] = useState(false);
  const [sceneQuestion, setSceneQuestion] = useState('Describe the visible scene briefly.');
  const [sceneDescription, setSceneDescription] = useState('');
  const [sceneRequestStatus, setSceneRequestStatus] = useState('');
  const [sceneRequestBusy, setSceneRequestBusy] = useState(false);
  const cloudEndpointConfigured = isSafeSceneEndpoint(SCENE_ASSISTANCE_ENDPOINT);

  useEffect(() => {
    if (sceneConsentOpen) {
      sceneConsentWasOpenRef.current = true;
      sceneConsentRef.current?.focus();
      const handleDialogKeyDown = (event) => {
        if (event.key === 'Escape') setSceneConsentOpen(false);
      };
      window.addEventListener('keydown', handleDialogKeyDown);
      return () => window.removeEventListener('keydown', handleDialogKeyDown);
    }
    if (sceneConsentWasOpenRef.current) {
      sceneConsentWasOpenRef.current = false;
      sceneConsentTriggerRef.current?.focus();
    }
  }, [sceneConsentOpen]);

  priorityRulesRef.current = priorityRules;
  voicePreferencesRef.current = voicePreferences;
  assistantLanguageRef.current = assistantLanguage;
  speakDetectionsRef.current = speakDetections;
  voiceListRef.current = localVoices;
  detectionsRef.current = detections;
  cameraOnRef.current = cameraOn;
  modelStatusRef.current = modelStatus;
  modelErrorRef.current = modelError;
  queueSpeechRef.current = queueAssistantSpeech;
  pumpSpeechRef.current = pumpSpeechQueue;

  function pumpSpeechQueue() {
    const speech = window.speechSynthesis;
    if (speakingRef.current || recognitionRef.current) return;
    if (!speech) {
      voiceQueueRef.current = [];
      setAssistantSpeaking(false);
      setAssistantStatus('Speech synthesis is not supported by this browser. Responses remain visible as text.');
      return;
    }
    const item = voiceQueueRef.current.shift();
    if (!item) return;
    const language = item.language || assistantLanguageRef.current;
    const voices = voiceListRef.current;
    const voice = voices.find((candidate) => candidate.lang?.toLowerCase().split('-')[0] === language.split('-')[0])
      || (item.allowAnyLocalVoice ? voices[0] : null);
    if (!voice) {
      setAssistantSpeaking(false);
      setAssistantStatus(`No installed local voice is available for ${ASSISTANT_LANGUAGES.find((entry) => entry.tag === language)?.label || language}. The response remains visible as text.`);
      pumpSpeechQueue();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(item.text);
    const generation = ++speechGenerationRef.current;
    utterance.voice = voice;
    utterance.lang = voice.lang || language;
    utterance.onstart = () => {
      if (generation !== speechGenerationRef.current) return;
      setAssistantSpeaking(true);
      setAssistantStatus('Speaking with a browser-listed local voice.');
    };
    utterance.onend = () => {
      if (generation !== speechGenerationRef.current) return;
      speakingRef.current = false;
      setAssistantSpeaking(false);
      setAssistantStatus(item.source === 'detection' ? 'Object description finished.' : 'Response finished. Tap to ask another question.');
      pumpSpeechQueue();
    };
    utterance.onerror = () => {
      if (generation !== speechGenerationRef.current) return;
      speakingRef.current = false;
      setAssistantSpeaking(false);
      setAssistantStatus('The local speech voice could not speak this response.');
      pumpSpeechQueue();
    };
    speakingRef.current = true;
    try {
      speech.speak(utterance);
    } catch {
      speakingRef.current = false;
      setAssistantSpeaking(false);
      setAssistantStatus('The browser could not start local speech output.');
      pumpSpeechQueue();
    }
  }

  function queueAssistantSpeech(text, { remember = true, record = true, source = 'response', language = assistantLanguage, allowAnyLocalVoice = false, eventId, priority = 'NONE', isPriority = false, defer = false } = {}) {
    if (remember) setLastAssistantResponse(text);
    if (record) addConversationTurn('assistant', text);
    voiceQueueRef.current.push({ text, source, language, allowAnyLocalVoice, eventId, priority, isPriority });
    voiceQueueRef.current.sort((first, second) => {
      const rank = (item) => item.source === 'response' ? 100 : item.source === 'guidance' ? 10 : priorityRank(item.priority);
      return rank(second) - rank(first);
    });
    if (voiceQueueRef.current.length > 10) {
      const oldestDetection = voiceQueueRef.current.findIndex((item) => item.source === 'detection' && !item.isPriority);
      voiceQueueRef.current.splice(oldestDetection >= 0 ? oldestDetection : 0, 1);
    }
    if (!defer) pumpSpeechQueue();
  }

  function cancelSpeechQueue(status = 'Speech stopped.') {
    speechGenerationRef.current += 1;
    voiceQueueRef.current = [];
    speakingRef.current = false;
    window.speechSynthesis?.cancel();
    setAssistantSpeaking(false);
    if (status) setAssistantStatus(status);
  }

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
    writePreference('largeText', largeText);
  }, [largeText]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
    writePreference('reduceMotion', reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
    writePreference('highContrast', highContrast);
  }, [highContrast]);

  useEffect(() => { writePreference('voiceGuidance', voiceGuidance); }, [voiceGuidance]);

  useEffect(() => { writePreference('priorityRules', priorityRules); }, [priorityRules]);
  useEffect(() => { writePreference('voicePreferences', voicePreferences); }, [voicePreferences]);
  useEffect(() => { writePreference('speakDetections', speakDetections); }, [speakDetections]);
  useEffect(() => { writePreference('cameraFacingMode', cameraFacingMode); }, [cameraFacingMode]);
  useEffect(() => { writePreference('assistantLanguage', assistantLanguage); }, [assistantLanguage]);

  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  useEffect(() => {
    const ready = ASSISTANT_LANGUAGES.find(({ tag }) => speechAvailability[tag] === 'available');
    if (ready && speechAvailability[assistantLanguage] !== 'available') {
      setAssistantLanguage(ready.tag);
    }
  }, [speechAvailability, localVoices, assistantLanguage]);

  useEffect(() => {
    const Recognition = speechRecognitionConstructor();
    if (!Recognition || typeof Recognition.available !== 'function') {
      setSpeechAvailability(Object.fromEntries(ASSISTANT_LANGUAGES.map(({ tag }) => [tag, 'unsupported'])));
      setAssistantStatus('On-device speech recognition is not available in this browser. No online fallback will be used.');
      return undefined;
    }
    let active = true;
    Promise.all(ASSISTANT_LANGUAGES.map(async ({ tag }) => {
      try {
        const result = await Recognition.available({ langs: [tag], processLocally: true });
        return [tag, result];
      } catch {
        return [tag, 'unavailable'];
      }
    })).then((entries) => {
      if (!active) return;
      const next = Object.fromEntries(entries);
      setSpeechAvailability(next);
      const ready = entries.filter(([, value]) => value === 'available').map(([tag]) => tag);
      if (ready.length === 0) {
        const needsInstall = entries.some(([, value]) => value === 'downloadable' || value === 'downloading');
        setAssistantStatus(needsInstall
          ? 'The browser reports this speech language pack is not installed or is downloading. This app will not download it.'
          : 'No supported on-device speech language is installed in this browser. Online recognition is disabled.');
      } else {
        setAssistantStatus(`Offline speech input verified for ${ready.map((tag) => ASSISTANT_LANGUAGES.find((item) => item.tag === tag)?.label).join(', ')}. Checking local voice output.`);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const inputReady = speechAvailability[assistantLanguage] === 'available';
    const outputReady = localVoices.some((voice) => voice.lang?.toLowerCase().split('-')[0] === assistantLanguage.split('-')[0]);
    const languageName = ASSISTANT_LANGUAGES.find((item) => item.tag === assistantLanguage)?.label || assistantLanguage;
    if (inputReady && outputReady) setAssistantStatus(`Offline speech input and a browser-listed local voice are available for ${languageName}.`);
    else if (inputReady) setAssistantStatus(`Offline speech input is available for ${languageName}; no matching local output voice is listed.`);
    else if (speechAvailability[assistantLanguage] !== 'checking') setAssistantStatus('Offline speech input is unavailable for the selected language. No online recognition fallback will be used.');
  }, [speechAvailability, localVoices, assistantLanguage]);

  useEffect(() => {
    document.getElementById('screen-heading')?.focus();
  }, [screen]);

  useEffect(() => {
    const message = SCREEN_GUIDANCE[screen];
    if (!voiceGuidance || !message || localVoices.length === 0 || !window.speechSynthesis) return;
    queueAssistantSpeech(message, { remember: false, record: false, source: 'guidance', allowAnyLocalVoice: true });
  }, [screen, voiceGuidance, localVoices]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}), { once: true });
    }
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      workerRef.current?.terminate();
      recognitionRef.current?.abort();
      speechGenerationRef.current += 1;
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    const speech = window.speechSynthesis;
    if (!speech) return undefined;
    const updateVoices = () => setLocalVoices(speech.getVoices().filter((voice) => voice.localService));
    updateVoices();
    speech.addEventListener?.('voiceschanged', updateVoices);
    speech.onvoiceschanged = updateVoices;
    return () => {
      speech.removeEventListener?.('voiceschanged', updateVoices);
      speech.onvoiceschanged = null;
    };
  }, []);

  useEffect(() => {
    voiceQueueRef.current = voiceQueueRef.current.filter((item) => item.source !== 'detection'
      || (item.isPriority
        ? voicePreferences.enabled && voicePreferences.priorities.includes(item.priority)
        : speakDetections));
  }, [voicePreferences, speakDetections]);

  useEffect(() => {
    if (!cameraOn) return undefined;
    let stopped = false;
    let workerReady = false;
    let lastVideoTime = -1;
    let lastInferenceAt = 0;
    const worker = new Worker(new URL('./vision.worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    busyRef.current = false;
    eventSelectorRef.current = new DetectionEventSelector();
    setModelStatus('Loading on-device model');
    setModelError('');

    const enqueueSpeech = (events) => {
      const preferences = voicePreferencesRef.current;
      const eligible = events
        .map((event) => ({ ...event, priority: priorityFor(event.label, priorityRulesRef.current) }))
        .map((event) => {
          const priorityAlert = preferences.enabled && event.priority !== 'NONE' && preferences.priorities.includes(event.priority);
          if (!priorityAlert && !speakDetectionsRef.current) return null;
          const imageWidth = videoRef.current?.videoWidth || 0;
          const position = detectionPosition(event, imageWidth);
          const article = /^[aeiou]/i.test(event.label) ? 'an' : 'a';
          return {
            eventId: event.eventId,
            priority: event.priority,
            isPriority: priorityAlert,
            text: priorityAlert
              ? `${event.priority.toLowerCase()} attention label. There is ${article} ${event.label} ${position}.`
              : event.description,
          };
        })
        .filter(Boolean)
        .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority));

      for (const event of eligible) {
        if (voiceQueueRef.current.some((queued) => queued.eventId === event.eventId)) continue;
        queueSpeechRef.current?.(event.text, {
          source: 'detection', language: assistantLanguageRef.current, remember: false, record: false,
          eventId: event.eventId, priority: event.priority, isPriority: event.isPriority, defer: true,
        });
      }
      pumpSpeechRef.current?.();
    };

    worker.onmessage = ({ data }) => {
      if (stopped) return;
      if (data.type === 'ready') {
        workerReady = true;
        setModelStatus('Detecting locally');
        return;
      }
      if (data.type === 'error') {
        busyRef.current = false;
        setModelStatus('Model error');
        setModelError(`Local detector could not start: ${data.message}`);
        return;
      }
      if (data.type === 'result') {
        busyRef.current = false;
        setDetections(data.detections);
        const events = eventSelectorRef.current.update(data.detections);
        if (events.length > 0) {
          const imageWidth = videoRef.current?.videoWidth || 0;
          const timedEvents = events.map((event) => {
            const article = /^[aeiou]/i.test(event.label) ? 'an' : 'a';
            const description = `There is ${article} ${event.label} ${detectionPosition(event, imageWidth)}.`;
            return { ...event, timestamp: data.wallTime, description };
          });
          setObjectEvents((current) => [...timedEvents, ...current].slice(0, 30));
          for (const event of timedEvents) {
            setLastDescription(event.description);
            setLastAssistantResponse(event.description);
            addConversationTurn('assistant', event.description);
          }
          enqueueSpeech(timedEvents);
        }
      }
    };
    worker.onerror = (event) => {
      busyRef.current = false;
      setModelStatus('Model error');
      setModelError(`Local detector worker failed: ${event.message || 'unknown worker error'}`);
    };
    worker.postMessage({ type: 'init' });

    const renderLoop = () => {
      if (stopped) return;
      rafRef.current = requestAnimationFrame(renderLoop);
      const video = videoRef.current;
      const now = performance.now();
      if (!workerReady || busyRef.current || !video || video.readyState < 2 || video.currentTime === lastVideoTime || now - lastInferenceAt < 250) return;
      lastVideoTime = video.currentTime;
      lastInferenceAt = now;
      busyRef.current = true;
      createImageBitmap(video).then((bitmap) => {
        if (stopped) {
          bitmap.close();
          return;
        }
        worker.postMessage({ type: 'frame', bitmap, timestamp: now, wallTime: Date.now() }, [bitmap]);
      }).catch((error) => {
        busyRef.current = false;
        setModelError(`Could not prepare camera frame: ${error.message}`);
      });
    };
    rafRef.current = requestAnimationFrame(renderLoop);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafRef.current);
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      busyRef.current = false;
      voiceQueueRef.current = voiceQueueRef.current.filter((item) => item.source !== 'detection');
    };
  }, [cameraOn]);

  async function startCamera({ announce = false } = {}) {
    if (cameraStartingRef.current || cameraOnRef.current) return;
    cameraStartingRef.current = true;
    const requestId = ++cameraRequestIdRef.current;
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('Camera unavailable');
      const message = 'Camera access requires a supported browser and a secure connection. Use localhost or HTTPS.';
      setCameraError(message);
      if (announce) respondToAssistant(message);
      cameraStartingRef.current = false;
      return;
    }
    setCameraStatus('Waiting for camera permission');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: cameraFacingMode } }, audio: false });
      if (requestId !== cameraRequestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      stream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => {
        if (streamRef.current !== stream) return;
        streamRef.current = null;
        if (videoRef.current) videoRef.current.srcObject = null;
        setCameraOn(false);
        setCameraStatus('Camera disconnected');
        setCameraError('The camera stopped unexpectedly. Check camera availability and press Start Scanning to try again.');
      }, { once: true }));
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      const actualFacingMode = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
      setCameraStatus(actualFacingMode ? `Camera is on (${actualFacingMode === 'environment' ? 'rear' : actualFacingMode === 'user' ? 'front' : actualFacingMode})` : 'Camera is on');
      if (announce) respondToAssistant('The camera preview is on. The local object detector is starting; I will describe only labels it actually detects.');
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      const denied = error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError';
      setCameraStatus(denied ? 'Camera permission not granted' : 'Camera unavailable');
      const message = denied
        ? 'Camera permission was not granted. Check this site’s browser permissions, then try again.'
        : 'The camera could not be started. Check that a camera is available and not in use by another app.';
      setCameraError(message);
      if (announce) respondToAssistant(message);
    } finally {
      cameraStartingRef.current = false;
    }
  }

  function stopCamera() {
    cameraRequestIdRef.current += 1;
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    setCameraStatus('Camera is off');
    setModelStatus('Model not loaded');
    setModelError('');
    setDetections([]);
    cancelSpeechQueue(null);
  }

  function addConversationTurn(role, text) {
    setConversation((current) => [...current, { id: `${Date.now()}-${Math.random()}`, role, text }].slice(-12));
  }

  function speakAssistant(text, { remember = true, record = true } = {}) {
    queueAssistantSpeech(text, { remember, record, source: 'response' });
  }

  function respondToAssistant(text) {
    speakAssistant(text);
  }

  function stopAssistantSpeaking() {
    cancelSpeechQueue('Speech stopped.');
  }

  function stopAssistantListening() {
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setAssistantListening(false);
    setAssistantStatus('Listening stopped.');
  }

  function currentSceneDescription(side = 'all') {
    if (!cameraOnRef.current) return 'The camera is off. Start scanning before asking me to describe the camera view.';
    if (modelStatusRef.current === 'Model error') return `The local detector is unavailable: ${modelErrorRef.current || 'model could not start'}. No scene description can be produced.`;
    if (modelStatusRef.current !== 'Detecting locally') return 'The local object detector is still starting. Please ask again in a moment.';
    const width = videoRef.current?.videoWidth || 0;
    const items = summarizeDetections(detectionsRef.current, width, side);
    if (items.length === 0) {
      return side === 'left'
        ? 'I have no current object labels on the left side of the camera view. This does not establish that the area is clear.'
        : side === 'center'
          ? 'I have no current object labels near the center of the camera view. This does not establish that the way ahead is clear.'
          : 'I have no objects above the detector threshold in the latest frame. This does not establish that the scene is empty or safe.';
    }
    const descriptions = items.map((item) => {
      lastMentionedLabelRef.current = item.label;
      const article = /^[aeiou]/i.test(item.label) ? 'an' : 'a';
      return `There is ${article} ${item.label} ${item.position}.`;
    });
    return `${descriptions.join(' ')} These positions refer only to the camera image. I cannot measure distance or confirm path safety.`;
  }

  function handleAssistantCommand(transcript) {
    const command = parseAssistantCommand(transcript, assistantLanguage);
    if (command.startsWith('switch-language:')) {
      const target = command.slice('switch-language:'.length);
      const languageName = ASSISTANT_LANGUAGES.find((item) => item.tag === target)?.label;
      if (!languageName || speechAvailability[target] !== 'available') {
        respondToAssistant(`${languageName || 'That'} offline speech input language is not currently installed. Choose an available language or install its browser speech pack first.`);
      } else {
        setAssistantLanguage(target);
        queueAssistantSpeech(`Voice command language switched to ${languageName}.`, { language: target });
      }
      return;
    }
    switch (command) {
      case 'start':
        if (cameraOnRef.current) {
          respondToAssistant('The camera preview is already on. Object detection is running locally if the model status says detecting locally.');
          break;
        }
        setScreen('dashboard');
        setAssistantStatus('Opening the camera after your command.');
        window.setTimeout(() => startCamera({ announce: true }), 0);
        break;
      case 'stop':
        stopCamera();
        respondToAssistant('Scanning stopped. The camera is off.');
        break;
      case 'describe': {
        const description = currentSceneDescription();
        setLastDescription(description);
        respondToAssistant(description);
        break;
      }
      case 'left': {
        const description = currentSceneDescription('left');
        setLastDescription(description);
        respondToAssistant(description);
        break;
      }
      case 'ahead': {
        const description = currentSceneDescription('center');
        setLastDescription(description);
        respondToAssistant(description);
        break;
      }
      case 'right': {
        const description = currentSceneDescription('right');
        setLastDescription(description);
        respondToAssistant(description);
        break;
      }
      case 'obstacle': {
        const labels = summarizeDetections(detectionsRef.current, videoRef.current?.videoWidth || 0).map((item) => item.label);
        respondToAssistant(cameraOnRef.current && modelStatusRef.current === 'Detecting locally' && labels.length
          ? `The detector currently labels ${labels.join(', ')} in the camera view. It cannot tell whether these are obstacles, measure how near they are, or confirm that a path is safe.`
          : 'I cannot determine whether an obstacle is nearby. The detector cannot measure distance or confirm path safety.');
        break;
      }
      case 'read-text':
        respondToAssistant('Text reading is not implemented in this prototype. I will not guess words from the camera image.');
        break;
      case 'where': {
        const label = lastMentionedLabelRef.current;
        const item = summarizeDetections(detectionsRef.current, videoRef.current?.videoWidth || 0).find((detection) => detection.label === label);
        respondToAssistant(item ? `The detector currently labels ${item.label} ${item.position}. This is a position in the camera image, not a measured direction or distance.` : 'I do not see the previously mentioned object label in the current frame.');
        break;
      }
      case 'repeat':
        if (lastAssistantResponse) speakAssistant(lastAssistantResponse, { remember: false });
        else respondToAssistant('I do not have an earlier response to repeat.');
        break;
      case 'stop-speaking':
        stopAssistantSpeaking();
        break;
      default:
        respondToAssistant('I could not match that request. Try asking me to describe the camera view, name labels on the left or ahead, report the limits of obstacle detection, repeat my last response, start scanning, or stop scanning.');
    }
  }

  function beginAssistantListening() {
    const Recognition = speechRecognitionConstructor();
    if (!Recognition || typeof Recognition.available !== 'function') {
      const message = 'This browser does not support verified on-device speech recognition. Online recognition is disabled.';
      speakAssistant(message);
      return;
    }
    if (speechAvailability[assistantLanguage] !== 'available') {
      speakAssistant('This language is not verified as installed for on-device speech recognition. No online fallback will be used.');
      return;
    }
    stopAssistantSpeaking();
    let receivedResult = false;
    const recognition = new Recognition();
    if (!('processLocally' in recognition)) {
      speakAssistant('This speech service cannot guarantee on-device recognition, so it was not started.');
      return;
    }
    try {
      recognition.processLocally = true;
    } catch {
      speakAssistant('The browser could not enforce on-device recognition, so it was not started.');
      return;
    }
    if (recognition.processLocally !== true) {
      speakAssistant('The browser could not enforce on-device recognition, so it was not started.');
      return;
    }
    recognition.lang = assistantLanguage;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    let heard = '';
    let failed = false;
    let silenceTimer;
    // Stop only after the speaker has paused. Every new word restarts the wait.
    const waitForPause = (milliseconds) => {
      window.clearTimeout(silenceTimer);
      silenceTimer = window.setTimeout(() => recognition.stop(), milliseconds);
    };
    recognition.onstart = () => { setAssistantListening(true); setAssistantStatus(`Listening in ${ASSISTANT_LANGUAGES.find((item) => item.tag === assistantLanguage)?.label || assistantLanguage}. Speak one request.`); waitForPause(8000); };
    recognition.onresult = (event) => {
      receivedResult = true;
      heard = Array.from(event.results, (result) => result[0].transcript.trim()).join(' ').trim();
      setAssistantStatus(`Hearing: ${heard}`);
      waitForPause(2000);
    };
    recognition.onerror = (event) => {
      window.clearTimeout(silenceTimer);
      failed = true;
      receivedResult = true;
      setAssistantListening(false);
      // "aborted" means listening was stopped on purpose, so there is nothing to report.
      if (event.error === 'aborted') return;
      const message = event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone access was denied. Allow microphone permission in browser settings and try again.'
        : event.error === 'language-not-supported'
          ? 'The installed offline language is no longer available. No online fallback was used.'
          : event.error === 'network'
            ? 'On-device speech recognition failed. No cloud recognition fallback was used.'
            : event.error === 'no-speech'
              ? 'No speech was heard. Tap the assistant and try again.'
              : `On-device speech recognition failed (${event.error || 'unknown error'}).`;
      speakAssistant(message);
    };
    recognition.onend = () => {
      window.clearTimeout(silenceTimer);
      const current = recognitionRef.current === recognition;
      if (current) recognitionRef.current = null;
      setAssistantListening(false);
      if (current && heard && !failed) {
        setAssistantStatus('Processing the request on this device.');
        addConversationTurn('user', heard);
        handleAssistantCommand(heard);
      }
      pumpSpeechRef.current();
      if (!receivedResult) setAssistantStatus((current) => current.startsWith('Listening in') || current.startsWith('Listening.') ? 'Listening ended without a command. Tap to try again.' : current);
    };
    recognitionRef.current = recognition;
    setAssistantStatus('Starting on-device speech recognition…');
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setAssistantListening(false);
      speakAssistant('The browser could not start its local microphone session. Check microphone permission and try again.');
    }
  }

  async function installAssistantLanguage() {
    const Recognition = speechRecognitionConstructor();
    const language = assistantLanguage;
    if (!navigator.onLine) {
      setAssistantStatus('Connect to the internet before requesting this browser-managed speech pack.');
      return;
    }
    if (!Recognition || typeof Recognition.install !== 'function') {
      setAssistantStatus('This browser does not provide an on-device speech-pack installer.');
      return;
    }
    setInstallingLanguage(true);
    setAssistantStatus(`Requesting the browser to install the ${ASSISTANT_LANGUAGES.find((item) => item.tag === language)?.label || language} offline speech pack. No cloud recognition will be used.`);
    try {
      const installed = await Recognition.install({ langs: [language], processLocally: true });
      if (!installed) throw new Error('The browser did not install the language pack.');
      const availability = await Recognition.available({ langs: [language], processLocally: true });
      setSpeechAvailability((current) => ({ ...current, [language]: availability }));
      setAssistantStatus(availability === 'available' ? 'Offline speech input is now available for this language.' : 'The browser finished its install request, but the language is still not verified as available.');
    } catch (error) {
      setAssistantStatus(`Offline speech-pack installation failed: ${error instanceof Error ? error.message : 'unknown error'}. No online recognition fallback will be used.`);
    } finally {
      setInstallingLanguage(false);
    }
  }

  function updatePriority(label, priority) {
    setPriorityRules((current) => {
      const next = { ...current };
      if (priority === 'NONE') delete next[label];
      else next[label] = priority;
      return next;
    });
  }

  function toggleSpokenPriority(priority) {
    setVoicePreferences((current) => ({
      ...current,
      priorities: current.priorities.includes(priority)
        ? current.priorities.filter((value) => value !== priority)
        : [...current.priorities, priority],
    }));
  }

  function testLocalVoice() {
    queueAssistantSpeech('Offline voice check.', { remember: false, record: false, source: 'response' });
  }

  async function requestAdvancedSceneDescription() {
    setSceneConsentOpen(false);
    if (!cloudEndpointConfigured) {
      setSceneRequestStatus('Online scene assistance is not configured. Set VITE_SCENE_ASSISTANCE_ENDPOINT to an HTTPS backend URL.');
      return;
    }
    if (!navigator.onLine) {
      setSceneRequestStatus('Online scene assistance is unavailable offline. Local detection remains available.');
      return;
    }
    const video = videoRef.current;
    if (!cameraOnRef.current || !video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setSceneRequestStatus('Start scanning and wait for a live camera frame before requesting an online description.');
      return;
    }
    const question = sceneQuestion.trim();
    if (!question) {
      setSceneRequestStatus('Enter a short question about this scene first.');
      return;
    }

    setSceneRequestBusy(true);
    setSceneRequestStatus('Capturing one frame and sending it to the configured scene-assistance service.');
    setSceneDescription('');
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('This browser could not prepare a still image.');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The camera frame could not be encoded.')), 'image/jpeg', 0.78));
      const form = new FormData();
      form.append('image', image, 'scene-frame.jpg');
      form.append('question', question);
      const response = await fetch(SCENE_ASSISTANCE_ENDPOINT, {
        method: 'POST',
        body: form,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`The configured service returned HTTP ${response.status}.`);
      const result = await response.json();
      const description = typeof result?.description === 'string' ? result.description.trim().slice(0, 2000) : '';
      if (!description) throw new Error('The service returned no scene description.');
      setSceneDescription(description);
      setSceneRequestStatus('Online description received. It may be incorrect; verify important details independently.');
      speakAssistant(description);
    } catch (error) {
      setSceneRequestStatus(`Online scene request failed: ${error instanceof Error ? error.message : 'unknown error'}. No description was generated by this app.`);
    } finally {
      setSceneRequestBusy(false);
    }
  }

  function beginAuth(mode) {
    setAuthMode(mode);
    setFullNameInput(profile?.fullName || '');
    setMobileInput(profile?.mobileNumber?.replace(/^\+91/, '') || '');
    setPendingProfile(null);
    setOtpInput('');
    setAuthError('');
    setScreen('auth');
  }

  function continueAsGuest() {
    setGuestMode(true);
    setAuthError('');
    setScreen('dashboard');
  }

  function submitProfile(event) {
    event.preventDefault();
    const cleanName = fullNameInput.trim().replace(/\s+/g, ' ');
    const cleanMobile = mobileInput.replace(/\D/g, '');
    if (cleanName.length < 2) {
      setAuthError('Enter your full name to continue.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setAuthError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setPendingProfile({ fullName: cleanName, mobileNumber: `+91${cleanMobile}` });
    setOtpInput('');
    setAuthError('');
    setScreen('otp');
  }

  function verifyDemoOtp(event) {
    event.preventDefault();
    if (!pendingProfile) {
      setAuthError('Enter your profile details first.');
      setScreen('auth');
      return;
    }
    if (otpInput !== DEMO_OTP) {
      setAuthError('That demo code does not match. Check the code shown below.');
      return;
    }
    setProfile(pendingProfile);
    setGuestMode(false);
    const saved = writePreference(PROFILE_KEY, pendingProfile);
    setStorageWarning(saved ? '' : 'Your profile is active for this visit, but local storage is unavailable so it could not be saved on this device.');
    setPendingProfile(null);
    setOtpInput('');
    setAuthError('');
    setObjectEvents([]);
    setScreen('dashboard');
  }

  function logout() {
    stopCamera();
    try { localStorage.removeItem(PROFILE_KEY); } catch { /* Continue with an in-memory logout. */ }
    setProfile(null);
    setGuestMode(false);
    setPendingProfile(null);
    setFullNameInput('');
    setMobileInput('');
    setOtpInput('');
    setObjectEvents([]);
    setDetections([]);
    setConversation([]);
    setLastAssistantResponse('');
    setLastDescription('');
    lastMentionedLabelRef.current = '';
    setStorageWarning('');
    setScreen('welcome');
  }

  const detectedLabels = [...new Set(detections.map((item) => item.label))].sort();
  const configuredLabels = Object.keys(priorityRules).sort();
  const ruleLabels = [...new Set([...detectedLabels, ...configuredLabels])];
  const voiceStatus = !('speechSynthesis' in window)
    ? 'Speech synthesis is not supported by this browser'
    : localVoices.length > 0
      ? `${localVoices.length} local voice${localVoices.length === 1 ? '' : 's'} listed`
      : 'Speech available; no local voice listed';

  function navigateTo(nextScreen) {
    if ((cameraOn || cameraStartingRef.current) && nextScreen !== 'detection' && nextScreen !== 'dashboard') stopCamera();
    setScreen(nextScreen);
  }

  function repeatLastDescription() {
    if (lastDescription) speakAssistant(lastDescription, { remember: false });
  }

  const signedIn = Boolean(profile) || guestMode;
  const displayName = profile?.fullName || 'Guest';
  const screenHeader = (title, description, backLabel = 'Back to dashboard') => (
    <section className="screen-intro" aria-labelledby="screen-heading">
      <button className="text-button" onClick={() => navigateTo('dashboard')}>{backLabel}</button>
      <p className="eyebrow">OFFLINE ASSISTIVE VISION</p>
      <h1 id="screen-heading" tabIndex="-1">{title}</h1>
      <p className="lede">{description}</p>
    </section>
  );

  if (screen !== 'detection') {
    return (
      <main className="app-shell">
        <header className="topbar">
          <button className="brand" onClick={() => navigateTo(signedIn ? 'dashboard' : 'welcome')} aria-label="Offline Assistive Vision home">
            <span className="brand-mark" aria-hidden="true">O</span><span>Offline Assistive Vision</span>
          </button>
          {signedIn ? <div className="topbar-user"><span>{displayName}</span><button className="text-button logout-button" onClick={logout}>Log out</button></div> : <span className="local-badge"><span aria-hidden="true" /> Works offline</span>}
        </header>
        {storageWarning && <p className="notice-warning" role="status">{storageWarning}</p>}

        {screen === 'welcome' && <section className="welcome-screen" id="main" aria-labelledby="screen-heading">
          <div className="welcome-art" aria-hidden="true"><span className="welcome-ring"><span /></span></div>
          <p className="eyebrow">YOUR ON-DEVICE ASSISTANT</p>
          <h1 id="screen-heading" tabIndex="-1">See a little more.<br />Stay in control.</h1>
          <p className="lede">Offline Assistive Vision helps you explore nearby objects with your camera. Detection runs on this device; you choose what deserves attention.</p>
          <div className="welcome-actions">
            <button className="button button-primary button-wide" onClick={() => beginAuth('register')}>Create local profile</button>
            <button className="button button-secondary button-wide" onClick={() => beginAuth('login')}>Sign in on this device</button>
            <button className="text-button guest-link" onClick={continueAsGuest}>Continue as guest (offline)</button>
          </div>
          <p className="privacy-note">No account server, SMS, or cloud detection is used in this prototype.</p>
        </section>}

        {screen === 'auth' && <>
          {screenHeader(authMode === 'register' ? 'Create your local profile' : 'Sign in on this device', 'Enter your name and Indian mobile number. This demo stays on this device; no message will be sent.')}
          <section className="form-card" aria-label="Local profile details">
            <form onSubmit={submitProfile}>
              <label className="form-field"><span>Full name</span><input autoComplete="name" required maxLength={80} value={fullNameInput} onChange={(event) => setFullNameInput(event.target.value)} placeholder="Your name" /></label>
            <label className="form-field"><span>Indian mobile number</span><span className="phone-entry"><span className="country-code" aria-label="India country code plus 91">+91</span><input type="tel" inputMode="numeric" autoComplete="tel-national" required maxLength={10} value={mobileInput} onChange={(event) => setMobileInput(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit mobile number" aria-describedby="mobile-help" /></span><small id="mobile-help">Enter 10 digits. The +91 country code is included for you.</small></label>
              {authError && <p className="error-message" role="alert">{authError}</p>}
              <button className="button button-primary button-wide" type="submit">Continue to demo verification</button>
            </form>
            <button className="text-button guest-link" onClick={() => navigateTo('welcome')}>Back</button>
          </section>
        </>}

        {screen === 'otp' && <>
          {screenHeader('Verify this demo profile', 'This is a local prototype check only. No real SMS or phone-number verification occurs.')}
          <section className="form-card" aria-label="Demo code verification">
            <div className="demo-otp"><span className="demo-label">DEMO OTP MODE</span><p>For this prototype, enter the displayed demo code:</p><strong className="demo-code">{DEMO_OTP}</strong><small>This fixed code is not sent by SMS and is never saved.</small></div>
            <form onSubmit={verifyDemoOtp}>
              <label className="form-field"><span>Six-digit demo code</span><input className="otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} value={otpInput} onChange={(event) => setOtpInput(event.target.value.replace(/\D/g, '').slice(0, 6))} aria-describedby="otp-help" /></label>
              <small id="otp-help">Code stays in memory only and is cleared after verification.</small>
              {authError && <p className="error-message" role="alert">{authError}</p>}
              <button className="button button-primary button-wide" type="submit">Verify demo code</button>
            </form>
            <button className="text-button guest-link" onClick={() => { setAuthError(''); setScreen('auth'); }}>Edit profile details</button>
          </section>
        </>}

        {screen === 'dashboard' && <>
          <section className="dashboard-intro" id="main" aria-labelledby="screen-heading">
            <p className="eyebrow">{guestMode ? 'GUEST MODE · OFFLINE READY' : 'YOUR PRIVATE WORKSPACE'}</p>
            <h1 id="screen-heading" tabIndex="-1">Hello, {displayName}</h1>
            <p className="lede">Choose what you would like to do. Your camera and detection stay under your control.</p>
          </section>
          <VoiceAssistantPanel status={assistantStatus} language={assistantLanguage} setLanguage={setAssistantLanguage} availability={speechAvailability} localVoices={localVoices} conversation={conversation} listening={assistantListening} speaking={assistantSpeaking} onListen={beginAssistantListening} onStopListening={stopAssistantListening} onStopSpeaking={stopAssistantSpeaking} onRepeat={repeatLastDescription} lastResponse={lastDescription} speakDetections={speakDetections} setSpeakDetections={setSpeakDetections} onInstallLanguage={installAssistantLanguage} installingLanguage={installingLanguage} online={isOnline} />
          <section className="workspace dashboard-scanner" aria-label="Camera scanning and on-device detection">
            <div className="camera-card">
              <div className="section-heading">
                <div><p className="eyebrow">LIVE CAMERA SCANNING</p><h2>What the camera detects</h2></div>
                <span className={`state-chip ${cameraOn ? 'is-active' : ''}`} aria-live="polite"><span className="state-dot" />{cameraStatus}</span>
              </div>
              <div className={`camera-view ${cameraOn ? 'has-video' : ''}`}>
                <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview. Camera images stay on this device." />
                {cameraOn && detections.length > 0 && <svg className="detection-overlay" viewBox={`0 0 ${videoRef.current?.videoWidth || 1} ${videoRef.current?.videoHeight || 1}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                  {detections.map((item, index) => <g key={`${item.label}-${index}`} className={`overlay-${priorityFor(item.label, priorityRules).toLowerCase()}`}><rect x={item.box.originX} y={item.box.originY} width={item.box.width} height={item.box.height} /><text x={item.box.originX + 4} y={Math.max(20, item.box.originY + 18)}>{item.label} {Math.round(item.score * 100)}%</text></g>)}
                </svg>}
                {!cameraOn && <div className="camera-empty"><span className="camera-symbol" aria-hidden="true">◎</span><p>Your camera preview will appear here after you start scanning</p></div>}
              </div>
              <label className="camera-choice"><span>Camera preference</span><select value={cameraFacingMode} disabled={cameraOn} onChange={(event) => setCameraFacingMode(event.target.value)}><option value="environment">Rear camera (preferred)</option><option value="user">Front camera (preferred)</option></select><small>Browser support varies; the device may use another available camera.</small></label>
              {cameraError && <p className="error-message" role="alert">{cameraError}</p>}
              {modelError && <p className="error-message" role="alert">{modelError}</p>}
              <div className="camera-actions"><p>EfficientDet-Lite0 processes camera frames locally. Camera access begins only after you press Start Scanning.</p>
                {cameraOn ? <button className="button button-secondary" onClick={stopCamera}>Stop Scanning</button> : <button className="button button-primary" onClick={startCamera} aria-label="Start camera scanning and request camera permission">Start Scanning</button>}
              </div>
              <div className="detection-results" aria-label="Latest detector results">
                <div className="result-heading"><h3>Detected objects</h3><span>{modelStatus}</span></div>
                {!cameraOn ? <p className="empty-results">Start scanning to run the local detector.</p>
                  : detections.length === 0 ? <p className="empty-results">{modelStatus === 'Detecting locally' ? 'No objects above the score threshold in the latest frame.' : 'Waiting for the local detector…'}</p>
                    : <ul className="detection-list">{detections.map((item, index) => { const priority = priorityFor(item.label, priorityRules); return <li key={`${item.label}-${index}`}><span><strong>{item.label}</strong><small>{Math.round(item.score * 100)}% confidence · {detectionPosition(item, videoRef.current?.videoWidth || 0)}</small></span><span className={`priority-pill priority-${priority.toLowerCase()}`}>{priority === 'NONE' ? 'Unprioritized' : `${priority} attention`}</span></li>; })}</ul>}
              </div>
              <div className="event-log" aria-live="polite" aria-relevant="additions text"><div className="result-heading"><h3>New stable detections</h3><span>3 consecutive frames</span></div>
                {objectEvents.length === 0 ? <p className="empty-results">No stable detections yet. Repeated frame detections are not announced.</p> : <ul className="event-list">{objectEvents.slice(0, 5).map((event) => <li key={event.eventId}><span>{event.label}<small>{detectionPosition(event, videoRef.current?.videoWidth || 0)}</small></span><small>{Math.round(event.score * 100)}% confidence</small></li>)}</ul>}
              </div>
              <section className="settings-card online-assistance" aria-labelledby="online-assistance-title">
                <p className="eyebrow">OPTIONAL ONLINE FEATURE</p><h3 id="online-assistance-title">Advanced scene assistance</h3>
                <p className="panel-copy">This feature sends one still camera frame and your question only after you confirm. It is separate from on-device detection and may produce mistakes.</p>
                {!cloudEndpointConfigured && <p className="privacy-note">Not connected: configure <code>VITE_SCENE_ASSISTANCE_ENDPOINT</code> with an HTTPS backend URL. No API key belongs in this app.</p>}
                {cloudEndpointConfigured && !isOnline && <p className="privacy-note">Unavailable offline. Local camera detection continues to work.</p>}
                <button ref={sceneConsentTriggerRef} className="button button-secondary" disabled={!cloudEndpointConfigured || !isOnline || !cameraOn || sceneRequestBusy} onClick={() => { setSceneConsentOpen(true); setSceneRequestStatus('Review the image-sharing request below. Nothing has been sent.'); }}>Ask about one camera frame</button>
                {sceneConsentOpen && <div ref={sceneConsentRef} className="scene-consent" role="dialog" aria-modal="false" tabIndex={-1} aria-labelledby="scene-consent-title" aria-describedby="scene-consent-copy">
                  <h4 id="scene-consent-title">Send one camera frame?</h4>
                  <p id="scene-consent-copy">If you choose Send, this app captures the current frame and sends that JPEG plus the question below to the configured online service. It does not send video, profile details, or detection history. The receiving service’s retention is outside this app’s control.</p>
                  <label className="form-field"><span>Question about this scene</span><input value={sceneQuestion} maxLength={300} onChange={(event) => setSceneQuestion(event.target.value)} aria-label="Question to send with the single camera image" /></label>
                  <div className="scene-consent-actions"><button className="button button-primary" disabled={sceneRequestBusy || !sceneQuestion.trim()} onClick={requestAdvancedSceneDescription}>Send this frame once</button><button className="button button-secondary" onClick={() => setSceneConsentOpen(false)}>Cancel</button></div>
                </div>}
                {sceneRequestBusy && <p role="status" aria-live="polite">Sending one requested frame…</p>}
                {sceneRequestStatus && <p className="privacy-note" role="status" aria-live="polite">{sceneRequestStatus}</p>}
                {sceneDescription && <div className="scene-description"><h4>Online scene response</h4><p>{sceneDescription}</p></div>}
              </section>
            </div>
            <aside className="status-column" aria-label="Detection and connection status">
              <article className="status-card"><div className="status-icon" aria-hidden="true">◎</div><div><p className="eyebrow">OBJECT DETECTION</p><h2>{modelStatus}</h2><p>EfficientDet-Lite0 int8 · runs locally in this browser.</p></div></article>
              <article className="status-card"><div className="status-icon voice-icon" aria-hidden="true">◖</div><div><p className="eyebrow">VOICE OUTPUT</p><h2>{localVoices.length > 0 ? 'Local voice listed' : 'Offline voice unavailable'}</h2><p>{voiceStatus}. New stable object labels are spoken only when local voice output is available.</p></div></article>
              <article className="status-card"><div><p className="eyebrow">NETWORK</p><h2>{isOnline ? 'Browser reports online' : 'Browser reports offline'}</h2><p>Detection uses the local model; no camera frames are uploaded. Offline use requires the app shell, model and runtime to be cached first.</p></div></article>
            </aside>
          </section>
          <nav className="dashboard-grid" aria-label="Main menu">
            <button className="dashboard-action action-primary" onClick={startCamera}><span className="action-number" aria-hidden="true">01</span><strong>Start Scanning</strong><small>Request camera access and use the local object model</small><span className="action-arrow" aria-hidden="true">→</span></button>
            <button className="dashboard-action" onClick={() => navigateTo('voice')}><span className="action-number" aria-hidden="true">02</span><strong>Voice Assistance</strong><small>Configure local spoken alerts and guidance</small><span className="action-arrow" aria-hidden="true">→</span></button>
            <button className="dashboard-action" onClick={() => navigateTo('settings')}><span className="action-number" aria-hidden="true">03</span><strong>Settings</strong><small>Adjust comfort and attention preferences</small><span className="action-arrow" aria-hidden="true">→</span></button>
            <button className="dashboard-action" onClick={() => navigateTo('activity')}><span className="action-number" aria-hidden="true">04</span><strong>Activity History</strong><small>Review events from this session</small><span className="action-arrow" aria-hidden="true">→</span></button>
          </nav>
          <p className="dashboard-footnote">Detection requires no login. Continue as guest any time from the welcome screen.</p>
        </>}

        {screen === 'voice' && <>
          {screenHeader('Voice assistance', 'Ask a spoken question about current local detections. Recognition is used only when the browser confirms the selected language is available on-device.')}
          <VoiceAssistantPanel status={assistantStatus} language={assistantLanguage} setLanguage={setAssistantLanguage} availability={speechAvailability} localVoices={localVoices} conversation={conversation} listening={assistantListening} speaking={assistantSpeaking} onListen={beginAssistantListening} onStopListening={stopAssistantListening} onStopSpeaking={stopAssistantSpeaking} onRepeat={repeatLastDescription} lastResponse={lastDescription} speakDetections={speakDetections} setSpeakDetections={setSpeakDetections} onInstallLanguage={installAssistantLanguage} installingLanguage={installingLanguage} online={isOnline} />
          <div className="settings-layout">
            <VoiceAlertPanel preferences={voicePreferences} onPreferencesChange={setVoicePreferences} onTogglePriority={toggleSpokenPriority} localVoices={localVoices} voiceStatus={voiceStatus} onTestVoice={testLocalVoice} />
            <section className="settings-card"><p className="eyebrow">VOICE GUIDANCE</p><h2>Spoken screen help</h2><p className="panel-copy">When enabled in Settings, the app reads a short page introduction using a local browser voice. It never reads your mobile number aloud.</p><button className="button button-secondary" onClick={() => navigateTo('settings')}>Open accessibility settings</button></section>
          </div>
        </>}

        {screen === 'settings' && <>
          {screenHeader('Settings', 'Make the interface easier to read and choose which detected classes receive an attention level.')}
          <div className="settings-layout">
            <AccessibilityPanel largeText={largeText} setLargeText={setLargeText} reduceMotion={reduceMotion} setReduceMotion={setReduceMotion} highContrast={highContrast} setHighContrast={setHighContrast} voiceGuidance={voiceGuidance} setVoiceGuidance={setVoiceGuidance} localVoices={localVoices} />
            <PriorityRulesPanel labels={ruleLabels} rules={priorityRules} onChange={updatePriority} />
          </div>
        </>}

        {screen === 'activity' && <>
          {screenHeader('Activity history', 'A temporary list of stable object events detected during this session. No camera footage or images are saved.')}
          <section className="history-card" aria-label="Session object events">
            <div className="result-heading"><h2>Recent object events</h2><span>{objectEvents.length} of 30</span></div>
            {objectEvents.length === 0
              ? <p className="empty-results">No stable events in this session yet. Start Detection to begin.</p>
              : <ul className="event-list">{objectEvents.map((event) => <li key={event.eventId}><span>{event.label}<small>{priorityFor(event.label, priorityRules) === 'NONE' ? 'No priority assigned' : `${priorityFor(event.label, priorityRules)} priority`}</small></span><small>{Math.round(event.score * 100)}% confidence · {new Date(event.timestamp || Date.now()).toLocaleTimeString()}</small></li>)}</ul>}
            <p className="privacy-note">History is held in memory only and is cleared when you log out or reload the app.</p>
          </section>
        </>}

        <footer className="footer"><span>Offline Assistive Vision</span><span>Local prototype · No cloud detection</span></footer>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigateTo('dashboard')} aria-label="Back to Offline Assistive Vision dashboard">
          <span className="brand-mark" aria-hidden="true">O</span><span>Offline Assistive Vision</span>
        </button>
        <div className="topbar-user"><span>{displayName}</span><button className="text-button logout-button" onClick={logout}>Log out</button></div>
      </header>

      <section className="intro" id="main" aria-labelledby="screen-heading">
        <button className="text-button" onClick={() => navigateTo('dashboard')}>Back to dashboard</button>
        <p className="eyebrow">LOCAL OBJECT DETECTION</p>
        <h1 id="screen-heading" tabIndex="-1">Start Scanning</h1>
        <p className="lede">Live object labels and scores run on this device. Priority levels are user configured; the detector cannot determine distance or whether an object is dangerous.</p>
      </section>

      <VoiceAssistantPanel status={assistantStatus} language={assistantLanguage} setLanguage={setAssistantLanguage} availability={speechAvailability} localVoices={localVoices} conversation={conversation} listening={assistantListening} speaking={assistantSpeaking} onListen={beginAssistantListening} onStopListening={stopAssistantListening} onStopSpeaking={stopAssistantSpeaking} onRepeat={repeatLastDescription} lastResponse={lastDescription} speakDetections={speakDetections} setSpeakDetections={setSpeakDetections} onInstallLanguage={installAssistantLanguage} installingLanguage={installingLanguage} online={isOnline} />

      <section className="workspace" aria-label="Live prototype status">
        <div className="camera-card">
          <div className="section-heading">
            <div><p className="eyebrow">CAMERA</p><h2>Live view</h2></div>
            <span className={`state-chip ${cameraOn ? 'is-active' : ''}`} aria-live="polite"><span className="state-dot" />{cameraStatus}</span>
          </div>
          <div className={`camera-view ${cameraOn ? 'has-video' : ''}`}>
            <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview" />
            {cameraOn && detections.length > 0 && (
              <svg className="detection-overlay" viewBox={`0 0 ${videoRef.current?.videoWidth || 1} ${videoRef.current?.videoHeight || 1}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                {detections.map((item, index) => (
                  <g key={`${item.label}-${index}`} className={`overlay-${priorityFor(item.label, priorityRules).toLowerCase()}`}>
                    <rect x={item.box.originX} y={item.box.originY} width={item.box.width} height={item.box.height} />
                    <text x={item.box.originX + 4} y={Math.max(20, item.box.originY + 18)}>{item.label} {Math.round(item.score * 100)}%</text>
                  </g>
                ))}
              </svg>
            )}
            {!cameraOn && <div className="camera-empty"><span className="camera-symbol" aria-hidden="true">◎</span><p>Your camera preview will appear here</p></div>}
          </div>
          <label className="camera-choice"><span>Camera preference</span><select value={cameraFacingMode} disabled={cameraOn} onChange={(event) => setCameraFacingMode(event.target.value)}><option value="environment">Rear camera (preferred)</option><option value="user">Front camera (preferred)</option></select><small>Browser support varies; the device may use another available camera.</small></label>
          {cameraError && <p className="error-message" role="alert">{cameraError}</p>}
          {modelError && <p className="error-message" role="alert">{modelError}</p>}
          <div className="camera-actions">
            <p>Camera and model load only after you choose to enable the camera.</p>
            {cameraOn
              ? <button className="button button-secondary" onClick={stopCamera}>Stop Scanning</button>
              : <button className="button button-primary" onClick={startCamera}>Start Scanning</button>}
          </div>
          <div className="detection-results">
            <div className="result-heading"><h3>Detected objects</h3><span>{modelStatus}</span></div>
            {!cameraOn
              ? <p className="empty-results">Enable the camera to start local detection.</p>
              : detections.length === 0
                ? <p className="empty-results">{modelStatus === 'Detecting locally' ? 'No objects above the score threshold in the latest frame.' : 'Waiting for the local detector…'}</p>
                : <ul className="detection-list">{detections.map((item, index) => {
                  const priority = priorityFor(item.label, priorityRules);
                  return <li key={`${item.label}-${index}`}>
                    <span><strong>{item.label}</strong><small>{Math.round(item.score * 100)}% confidence · {detectionPosition(item, videoRef.current?.videoWidth || 0)}</small></span>
                    <span className={`priority-pill priority-${priority.toLowerCase()}`}>{priority === 'NONE' ? 'Unprioritized' : priority}</span>
                  </li>;
                })}</ul>}
          </div>
          <div className="event-log" aria-live="polite" aria-relevant="additions text">
            <div className="result-heading"><h3>New object events</h3><span>3 consecutive frames</span></div>
            {objectEvents.length === 0
              ? <p className="empty-results">No stable object events yet. The same visible object is not re-announced frame by frame.</p>
              : <ul className="event-list">{objectEvents.map((event) => <li key={event.eventId}><span>{event.label}</span><small>{Math.round(event.score * 100)}% · {new Date(event.timestamp || Date.now()).toLocaleTimeString()}</small></li>)}</ul>}
          </div>
        </div>

        <aside className="status-column" aria-label="Feature status and preferences">
          <article className="status-card">
            <div className="status-icon" aria-hidden="true">⌕</div>
            <div><p className="eyebrow">OBJECT DETECTION</p><h2>{modelStatus}</h2><p>EfficientDet-Lite0 int8 · runs locally in this browser.</p></div>
            <span className={`status-label ${modelStatus === 'Detecting locally' ? 'status-ready' : ''}`}>{modelStatus === 'Detecting locally' ? 'ON DEVICE' : 'MODEL STATUS'}</span>
          </article>
          <article className="status-card">
            <div className="status-icon voice-icon" aria-hidden="true">◖</div>
            <div><p className="eyebrow">VOICE ALERTS</p><h2>{localVoices.length > 0 ? 'Local voice listed' : 'Unavailable offline'}</h2><p>{voiceStatus}. Alerts use only a browser voice marked local.</p></div>
            <span className={`status-label ${localVoices.length > 0 ? 'status-ready' : ''}`}>{localVoices.length > 0 ? 'LOCAL VOICE' : 'CHECK DEVICE'}</span>
          </article>

          <section className="settings-card" aria-labelledby="settings-title">
            <p className="eyebrow">PREFERENCES</p><h2 id="settings-title">Comfort, priorities &amp; voice</h2>
            <label className="setting-row"><span><strong>Larger text</strong><small>Make interface text easier to read</small></span><input type="checkbox" checked={largeText} onChange={(event) => setLargeText(event.target.checked)} /></label>
            <label className="setting-row"><span><strong>Reduce motion</strong><small>Limit interface transitions</small></span><input type="checkbox" checked={reduceMotion} onChange={(event) => setReduceMotion(event.target.checked)} /></label>

            <div className="priority-settings">
              <h3>Priority rules</h3>
              <p>Assign levels only when useful for your study scenario. No labels are prioritized by default.</p>
              {ruleLabels.length === 0
                ? <p className="empty-results">Detected labels will appear here for configuration.</p>
                : ruleLabels.map((label) => <label className="priority-setting" key={label}>
                  <span>{label}</span>
                  <select value={priorityRules[label] || 'NONE'} onChange={(event) => updatePriority(label, event.target.value)} aria-label={`Priority level for ${label}`}>
                    {PRIORITY_LEVELS.map((level) => <option value={level} key={level}>{level === 'NONE' ? 'No priority' : level}</option>)}
                  </select>
                </label>)}
              <p className="priority-note">These are user-set attention levels, not a judgement that an object is dangerous. No distance, motion or collision risk is inferred.</p>
            </div>

            <div className="voice-settings">
              <label className="setting-row"><span><strong>Speak new prioritized events</strong><small>Only stable new objects with an assigned level</small></span><input type="checkbox" checked={voicePreferences.enabled} disabled={localVoices.length === 0} onChange={(event) => setVoicePreferences((current) => ({ ...current, enabled: event.target.checked }))} /></label>
              <p className="voice-level-title">Announce selected levels</p>
              <div className="voice-levels">{['HIGH', 'MEDIUM', 'LOW'].map((level) => <label key={level}><input type="checkbox" checked={voicePreferences.priorities.includes(level)} onChange={() => toggleSpokenPriority(level)} />{level}</label>)}</div>
              <button className="button button-secondary voice-test" onClick={testLocalVoice} disabled={localVoices.length === 0}>Test local voice</button>
            </div>

            <p className="offline-note"><span aria-hidden="true">●</span> The built app caches its model, inference runtime and shell for offline use after the first load.</p>
          </section>
        </aside>
      </section>

      <footer className="footer"><span>Offline Assistive Vision</span><span>Research prototype · Object labels can be wrong</span></footer>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
