package org.example.offlineassistivevision

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import org.example.offlineassistivevision.camera.CameraPreview
import org.example.offlineassistivevision.speech.OfflineVoiceController

private val Ink = Color(0xFF10252E)
private val Canvas = Color(0xFFF2F6F4)
private val Forest = Color(0xFF075D4D)
private val Border = Color(0xFFCBD8D3)

class MainActivity : ComponentActivity() {
    private var scanning by mutableStateOf(false)
    private var cameraMessage by mutableStateOf("Camera is off")
    private var assistantMessage by mutableStateOf("Voice assistant is ready to check offline speech support.")
    private var heardCommand by mutableStateOf("")
    private var availableLanguages by mutableStateOf<Set<String>>(emptySet())
    private var selectedLanguage by mutableStateOf("en-US")
    private var lastResponse by mutableStateOf("Welcome to Offline Assistive Vision.")
    private var listening by mutableStateOf(false)
    private lateinit var voiceController: OfflineVoiceController

    private val cameraPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startScanning()
        else {
            cameraMessage = "Camera permission was not granted. Allow camera access in Android settings to start scanning."
            respond(cameraMessage)
        }
    }

    private val microphonePermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) voiceController.listen(selectedLanguage)
        else {
            listening = false
            assistantMessage = "Microphone permission was not granted. Allow it in Android settings to use voice commands."
            speakResponse(assistantMessage)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        voiceController = OfflineVoiceController(
            context = this,
            onStatus = { message ->
                assistantMessage = message
                listening = message.startsWith("Listening") || message.startsWith("Processing")
            },
            onAvailableLanguages = { languages ->
                availableLanguages = languages
                if (selectedLanguage !in languages && languages.isNotEmpty()) selectedLanguage = languages.first()
            },
            onTranscript = ::handleVoiceCommand,
        )
        voiceController.initialize()
        setContent {
            AssistiveVisionTheme {
                AssistiveVisionScreen(
                    scanning = scanning,
                    cameraMessage = cameraMessage,
                    assistantMessage = assistantMessage,
                    heardCommand = heardCommand,
                    availableLanguages = availableLanguages,
                    selectedLanguage = selectedLanguage,
                    listening = listening,
                    onLanguageSelected = { selectedLanguage = it },
                    onAssistantTap = ::startListening,
                    onStartScanning = ::requestCamera,
                    onStopScanning = ::stopScanning,
                    onCameraError = { message -> cameraMessage = message; respond(message) },
                    lifecycleOwner = this,
                )
            }
        }
    }

    override fun onDestroy() {
        if (::voiceController.isInitialized) voiceController.close()
        super.onDestroy()
    }

    private fun startListening() {
        if (availableLanguages.isEmpty()) {
            assistantMessage = "No verified offline speech input and output language is installed. Check Android speech and text-to-speech settings."
            speakResponse(assistantMessage)
            return
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            voiceController.listen(selectedLanguage)
        } else {
            assistantMessage = "Microphone permission is needed only while you use voice commands."
            microphonePermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun requestCamera() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startScanning()
        } else {
            cameraMessage = "Camera permission is needed to show the live preview."
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun startScanning() {
        scanning = true
        cameraMessage = "Camera preview is on. On-device object detection is not installed in Stage 1."
        respond(cameraMessage)
    }

    private fun stopScanning() {
        scanning = false
        cameraMessage = "Camera is off."
        respond("Scanning stopped. The camera is off.")
    }

    private fun handleVoiceCommand(transcript: String) {
        heardCommand = "Heard: $transcript"
        val command = commandFor(transcript, selectedLanguage)
        when (command) {
            VoiceCommand.START -> requestCamera()
            VoiceCommand.STOP -> stopScanning()
            VoiceCommand.DESCRIBE -> {
                val response = if (scanning) {
                    "The camera preview is on, but the offline object detection model is not installed yet, so I cannot describe the surroundings."
                } else {
                    "Start scanning first. The offline object detection model is not installed yet, so I cannot describe the surroundings."
                }
                respond(response)
            }
            VoiceCommand.REPEAT -> speakResponse(lastResponse)
            null -> respond("I did not recognize that command. Say start scanning, stop scanning, describe surroundings, or repeat last response.")
        }
    }

    private fun commandFor(transcript: String, languageTag: String): VoiceCommand? {
        val normalized = transcript.lowercase().replace(Regex("[^\\p{L}\\p{N}\\s]"), " ").trim().replace(Regex("\\s+"), " ")
        val phrases = when (languageTag.substringBefore('-')) {
            "kn" -> mapOf(
                "ಸ್ಕ್ಯಾನಿಂಗ್ ಪ್ರಾರಂಭಿಸಿ" to VoiceCommand.START,
                "ಸ್ಕ್ಯಾನಿಂಗ್ ನಿಲ್ಲಿಸಿ" to VoiceCommand.STOP,
                "ಸುತ್ತಮುತ್ತಲನ್ನು ವಿವರಿಸಿ" to VoiceCommand.DESCRIBE,
                "ಕೊನೆಯ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಪುನರಾವರ್ತಿಸಿ" to VoiceCommand.REPEAT,
            )
            "te" -> mapOf(
                "స్కానింగ్ ప్రారంభించు" to VoiceCommand.START,
                "స్కానింగ్ ఆపు" to VoiceCommand.STOP,
                "చుట్టూ ఏముంది" to VoiceCommand.DESCRIBE,
                "చివరి సమాధానాన్ని మళ్లీ చెప్పు" to VoiceCommand.REPEAT,
            )
            "hi" -> mapOf(
                "स्कैनिंग शुरू करें" to VoiceCommand.START,
                "स्कैनिंग बंद करें" to VoiceCommand.STOP,
                "आसपास का वर्णन करें" to VoiceCommand.DESCRIBE,
                "पिछला जवाब दोहराएँ" to VoiceCommand.REPEAT,
            )
            else -> mapOf(
                "start scanning" to VoiceCommand.START,
                "start scan" to VoiceCommand.START,
                "stop scanning" to VoiceCommand.STOP,
                "stop scan" to VoiceCommand.STOP,
                "describe surroundings" to VoiceCommand.DESCRIBE,
                "what is around me" to VoiceCommand.DESCRIBE,
                "repeat last response" to VoiceCommand.REPEAT,
                "repeat that" to VoiceCommand.REPEAT,
            )
        }
        return phrases[normalized]
    }

    private fun respond(message: String) {
        lastResponse = message
        assistantMessage = message
        speakResponse(message)
    }

    private fun speakResponse(message: String) {
        if (::voiceController.isInitialized) voiceController.speak(message, selectedLanguage)
    }
}

private enum class VoiceCommand { START, STOP, DESCRIBE, REPEAT }

@Composable
private fun AssistiveVisionTheme(content: @Composable () -> Unit) {
    val scheme = MaterialTheme.colorScheme.copy(
        primary = Forest,
        onPrimary = Color.White,
        background = Canvas,
        onBackground = Ink,
        surface = Color.White,
        onSurface = Ink,
        surfaceVariant = Color(0xFFE2EAE6),
        onSurfaceVariant = Ink,
        outline = Border,
    )
    MaterialTheme(colorScheme = scheme, content = content)
}

@Composable
private fun AssistiveVisionScreen(
    scanning: Boolean,
    cameraMessage: String,
    assistantMessage: String,
    heardCommand: String,
    availableLanguages: Set<String>,
    selectedLanguage: String,
    listening: Boolean,
    onLanguageSelected: (String) -> Unit,
    onAssistantTap: () -> Unit,
    onStartScanning: () -> Unit,
    onStopScanning: () -> Unit,
    onCameraError: (String) -> Unit,
    lifecycleOwner: androidx.lifecycle.LifecycleOwner,
) {
    Column(
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Text("Offline Assistive Vision", fontSize = 30.sp, fontWeight = FontWeight.Bold, color = Ink)
        Text("Your camera, voice commands, and future object detection are designed to work on this device.", fontSize = 18.sp, lineHeight = 27.sp, color = Ink)

        StatusCard(title = "CAMERA", message = cameraMessage)
        if (scanning) {
            CameraPreview(lifecycleOwner = lifecycleOwner, onError = onCameraError)
            Text(
                "Object detection model unavailable. Stage 1 provides camera preview and voice controls only; no objects are being detected.",
                fontSize = 17.sp,
                lineHeight = 24.sp,
                color = Ink,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            OutlinedButton(onClick = onStopScanning, modifier = Modifier.fillMaxWidth().height(64.dp)) {
                Text("Stop scanning", fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
            }
        } else {
            Surface(
                modifier = Modifier.fillMaxWidth().height(220.dp),
                shape = RoundedCornerShape(20.dp),
                color = Color(0xFFE2EAE6),
                border = BorderStroke(1.dp, Border),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text("Camera is off", fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                }
            }
        }

        Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, Border)) {
            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("VOICE ASSISTANT", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Forest, letterSpacing = 1.2.sp)
                Text(
                    assistantMessage,
                    fontSize = 18.sp,
                    lineHeight = 26.sp,
                    color = Ink,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
                if (heardCommand.isNotBlank()) Text(heardCommand, fontSize = 16.sp, color = Ink)
            }
        }

        Button(
            onClick = onAssistantTap,
            modifier = Modifier.fillMaxWidth().height(92.dp).semantics {
                contentDescription = if (listening) "Listening for an offline voice command" else "Voice assistant. Tap, then speak a command."
            },
            shape = RoundedCornerShape(22.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Forest),
        ) {
            Text(if (listening) "Listening…" else "Tap to speak", fontSize = 26.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        }
        Text("Commands: Start scanning · Stop scanning · Describe surroundings · Repeat last response", fontSize = 16.sp, lineHeight = 23.sp, color = Ink)
        Text("Voice commands use only verified installed offline speech resources. No cloud recognition fallback is used.", fontSize = 15.sp, lineHeight = 22.sp, color = Ink)

        LanguagePicker(
            availableLanguages = availableLanguages,
            selectedLanguage = selectedLanguage,
            onLanguageSelected = onLanguageSelected,
        )

        OutlinedButton(
            onClick = if (scanning) onStopScanning else onStartScanning,
            modifier = Modifier.fillMaxWidth().height(64.dp),
            shape = RoundedCornerShape(16.dp),
        ) {
            Text(if (scanning) "Turn camera off" else "Start camera preview", fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
        }
        Text("Stage 1 does not include an object detection model. Camera images are previewed only and are not saved.", fontSize = 15.sp, lineHeight = 22.sp, color = Ink)
    }
}

@Composable
private fun StatusCard(title: String, message: String) {
    Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, Border)) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Forest, letterSpacing = 1.2.sp)
            Text(message, fontSize = 18.sp, lineHeight = 25.sp, color = Ink, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        }
    }
}

@Composable
private fun LanguagePicker(
    availableLanguages: Set<String>,
    selectedLanguage: String,
    onLanguageSelected: (String) -> Unit,
) {
    val languages = listOf("en-US" to "English", "kn-IN" to "Kannada", "te-IN" to "Telugu", "hi-IN" to "Hindi")
    var expanded by androidx.compose.runtime.remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("Offline speech language", fontSize = 19.sp, fontWeight = FontWeight.Bold, color = Ink)
        Box {
            OutlinedButton(onClick = { expanded = true }, modifier = Modifier.fillMaxWidth().height(58.dp)) {
                Text(languages.firstOrNull { it.first == selectedLanguage }?.second ?: "Choose language", fontSize = 18.sp)
                Spacer(Modifier.width(8.dp))
                Text("Change", fontSize = 16.sp)
            }
            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                languages.forEach { (tag, label) ->
                    val available = tag in availableLanguages
                    DropdownMenuItem(
                        text = { Text(if (available) label else "$label — offline resources unavailable") },
                        enabled = available,
                        onClick = { onLanguageSelected(tag); expanded = false },
                        leadingIcon = { RadioButton(selected = selectedLanguage == tag, onClick = null, enabled = available) },
                    )
                }
            }
        }
        Text("A language is selectable only when both offline recognition and an offline voice are installed.", fontSize = 15.sp, lineHeight = 22.sp, color = Ink)
    }
}
