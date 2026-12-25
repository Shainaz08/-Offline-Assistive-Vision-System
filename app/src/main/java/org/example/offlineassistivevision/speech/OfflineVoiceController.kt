package org.example.offlineassistivevision.speech

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import java.util.Locale
import java.util.concurrent.Executor

/** System speech APIs only. Recognition always uses the explicit on-device recognizer. */
class OfflineVoiceController(
    context: Context,
    private val onStatus: (String) -> Unit,
    private val onAvailableLanguages: (Set<String>) -> Unit,
    private val onTranscript: (String) -> Unit,
) {
    private val appContext = context.applicationContext
    private val mainExecutor = Executor { command -> android.os.Handler(context.mainLooper).post(command) }
    private var textToSpeech: TextToSpeech? = null
    private var recognizer: SpeechRecognizer? = null
    private var offlineVoices: List<Voice> = emptyList()
    private var recognitionLanguages: Set<String> = emptySet()
    private var activeLanguageTag = "en-US"
    private var closed = false

    val languageTags = listOf("en-US", "kn-IN", "te-IN", "hi-IN")

    fun initialize() {
        onStatus("Checking offline speech resources…")
        textToSpeech = TextToSpeech(appContext) { result ->
            if (closed) return@TextToSpeech
            if (result != TextToSpeech.SUCCESS) {
                offlineVoices = emptyList()
                publishLanguages()
                onStatus("Offline voice output is unavailable. Check Android text-to-speech settings.")
                return@TextToSpeech
            }
            offlineVoices = textToSpeech?.voices.orEmpty().filter(::isUsableOfflineVoice)
            refreshLanguageIntersection()
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !SpeechRecognizer.isOnDeviceRecognitionAvailable(appContext)) {
            recognitionLanguages = emptySet()
            publishLanguages()
            onStatus("On-device speech recognition is unavailable on this device. No online fallback will be used.")
            return
        }

        try {
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(appContext).apply {
                setRecognitionListener(recognitionListener)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                checkInstalledRecognitionLanguages()
            } else {
                // Before Android 13, the platform has no installed-language inventory API.
                // Keep all language options disabled rather than assume offline support.
                recognitionLanguages = emptySet()
                publishLanguages()
                onStatus("Android can listen locally, but this Android version cannot verify installed offline languages.")
            }
        } catch (_: UnsupportedOperationException) {
            recognitionLanguages = emptySet()
            publishLanguages()
            onStatus("On-device speech recognition is unavailable. No online fallback will be used.")
        }
    }

    private fun checkInstalledRecognitionLanguages() {
        val service = recognizer ?: return
        val installed = mutableSetOf<String>()
        val languages = languageTags.toList()

        fun checkNext(index: Int) {
            if (closed) return
            if (index >= languages.size) {
                recognitionLanguages = installed
                refreshLanguageIntersection()
                return
            }
            val tag = languages[index]
            service.checkRecognitionSupport(recognitionIntent(tag), mainExecutor, object : RecognitionSupportCallback {
                override fun onSupportResult(support: RecognitionSupport) {
                    val ready = support.installedOnDeviceLanguages
                    if (ready.any { languageMatches(it, tag) }) installed += tag
                    checkNext(index + 1)
                }

                override fun onError(error: Int) {
                    // A recognizer that cannot report installed packs is not treated as offline-ready.
                    checkNext(index + 1)
                }
            })
        }
        checkNext(0)
    }

    private fun refreshLanguageIntersection() {
        val enabled = languageTags.filter { tag ->
            recognitionLanguages.contains(tag) && offlineVoices.any { languageMatches(it.locale.toLanguageTag(), tag) }
        }.toSet()
        publishLanguages(enabled)
        if (enabled.isEmpty()) {
            onStatus("No matching offline speech input and voice resources are installed for English, Kannada, Telugu, or Hindi.")
        } else {
            onStatus("Offline speech ready for: ${enabled.joinToString { displayName(it) }}")
        }
    }

    private fun publishLanguages(languages: Set<String> = emptySet()) {
        onAvailableLanguages(languages)
    }

    private fun reportError(message: String, languageTag: String = activeLanguageTag) {
        onStatus(message)
        val tts = textToSpeech ?: return
        val voice = offlineVoices.firstOrNull { languageMatches(it.locale.toLanguageTag(), languageTag) }
            ?: offlineVoices.firstOrNull()
            ?: return
        tts.stop()
        if (tts.setVoice(voice) == TextToSpeech.SUCCESS) {
            tts.speak(message, TextToSpeech.QUEUE_FLUSH, Bundle(), "oav-error-${System.nanoTime()}")
        }
    }

    fun listen(languageTag: String) {
        if (closed) return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || languageTag !in recognitionLanguages ||
            offlineVoices.none { languageMatches(it.locale.toLanguageTag(), languageTag) }
        ) {
            reportError("Offline speech is not installed for ${displayName(languageTag)}. Choose an enabled language or install offline speech resources in Android settings.", languageTag)
            return
        }
        val service = recognizer
        if (service == null || !SpeechRecognizer.isOnDeviceRecognitionAvailable(appContext)) {
            reportError("On-device speech recognition is unavailable. No online fallback will be used.", languageTag)
            return
        }
        activeLanguageTag = languageTag
        textToSpeech?.stop()
        onStatus("Listening in ${displayName(languageTag)}. Say one command.")
        try {
            service.startListening(recognitionIntent(languageTag))
        } catch (_: SecurityException) {
            reportError("Microphone permission is required for voice commands.", languageTag)
        } catch (_: RuntimeException) {
            reportError("The offline recognizer could not start. Try again.", languageTag)
        }
    }

    fun speak(message: String, languageTag: String) {
        if (closed) return
        val tts = textToSpeech
        val voice = offlineVoices.firstOrNull { languageMatches(it.locale.toLanguageTag(), languageTag) }
        if (tts == null || voice == null) {
            onStatus("No installed offline voice is available for ${displayName(languageTag)}.")
            return
        }
        tts.stop()
        val selected = tts.setVoice(voice)
        if (selected != TextToSpeech.SUCCESS) {
            onStatus("The offline voice for ${displayName(languageTag)} could not be selected.")
            return
        }
        val result = tts.speak(message, TextToSpeech.QUEUE_FLUSH, Bundle(), "oav-${System.nanoTime()}")
        if (result != TextToSpeech.SUCCESS) onStatus("Offline voice output failed. Check Android text-to-speech settings.")
    }

    fun cancelListening() {
        recognizer?.cancel()
    }

    fun close() {
        closed = true
        recognizer?.cancel()
        recognizer?.destroy()
        recognizer = null
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        textToSpeech = null
    }

    private fun isUsableOfflineVoice(voice: Voice): Boolean =
        !voice.isNetworkConnectionRequired &&
            TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in voice.features

    private fun recognitionIntent(languageTag: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
    }

    private fun languageMatches(candidate: String, requested: String): Boolean =
        Locale.forLanguageTag(candidate).language.equals(Locale.forLanguageTag(requested).language, ignoreCase = true)

    private fun displayName(tag: String): String = when (Locale.forLanguageTag(tag).language) {
        "en" -> "English"
        "kn" -> "Kannada"
        "te" -> "Telugu"
        "hi" -> "Hindi"
        else -> tag
    }

    private val recognitionListener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) = onStatus("Listening. Say one command.")
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = onStatus("Processing command offline…")
        override fun onPartialResults(partialResults: Bundle?) = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit

        override fun onResults(results: Bundle?) {
            val phrase = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            if (phrase.isNullOrBlank()) reportError("No command was recognized. Tap the voice assistant and try again.")
            else onTranscript(phrase)
        }

        override fun onError(error: Int) {
            val message = when (error) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is required for voice commands."
                SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "That offline language is no longer available. Check Android speech settings."
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "I did not catch a command. Tap the voice assistant and try again."
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "The on-device recognizer failed. No cloud fallback was used. Check the installed offline language pack."
                else -> "Offline speech recognition failed. Please try again."
            }
            reportError(message)
        }
    }
}
