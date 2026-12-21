import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/api_config.dart';
import '../../core/audio/assistant_player_control.dart';
import '../../core/services/language_service.dart';
import '../../core/services/tts_service.dart';
import '../../core/services/voice_assistant_service.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models/song_model.dart';
import '../../data/services/auth_service.dart';
import 'rive/rive_audio_visualizer.dart';
import '../screens/premium/premium_screen.dart';

enum VoiceState { idle, listening, processing, speaking, responding, error }

class VoiceAiDjSheet extends StatefulWidget {
  final Function(List<dynamic>? actions, List<Song> songs)? onExecuteActions;
  final String? conversationId;

  const VoiceAiDjSheet({
    super.key,
    this.onExecuteActions,
    this.conversationId,
  });

  static Future<void> show(
    BuildContext context, {
    Function(List<dynamic>? actions, List<Song> songs)? onExecuteActions,
    String? conversationId,
  }) async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => VoiceAiDjSheet(
        onExecuteActions: onExecuteActions,
        conversationId: conversationId,
      ),
    );
  }

  @override
  State<VoiceAiDjSheet> createState() => _VoiceAiDjSheetState();
}

class _VoiceAiDjSheetState extends State<VoiceAiDjSheet>
    with SingleTickerProviderStateMixin {
  final VoiceAssistantService _voiceService = VoiceAssistantService();
  final TtsService _ttsService = TtsService();

  VoiceState _state = VoiceState.idle;
  String _liveTranscript = '';
  String _assistantReply = '';
  String _errorMessage = '';
  List<Song> _actionSongs = [];
  bool _isSubmitting = false;

  List<dynamic>? _pendingActions;
  List<Song> _pendingSongs = [];

  late AnimationController _pulseController;
  late Animation<double> _pulseAnimation;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    )..repeat(reverse: true);

    _pulseAnimation = Tween<double>(begin: 1.0, end: 1.25).animate(
      CurvedAnimation(parent: _pulseController, curve: Curves.easeInOut),
    );

    // Setup TTS callbacks
    _ttsService.initialize();
    _ttsService.onStart = () {
      if (mounted) {
        setState(() => _state = VoiceState.speaking);
      }
    };
    _ttsService.onCompletion = () {
      _handleTtsCompleted();
    };
    _ttsService.onError = (errorMsg) {
      debugPrint('[VoiceAiDjSheet] TTS error: $errorMsg');
      // Graceful fallback: continue with music action even if TTS errors
      _handleTtsCompleted();
    };

    // Auto-start listening on modal open
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _startVoiceSession();
    });
  }

  @override
  void dispose() {
    _pulseController.dispose();
    _voiceService.cancelListening();
    _ttsService.stop();
    super.dispose();
  }

  Future<void> _startVoiceSession() async {
    if (!mounted || _isSubmitting) return;

    // Interruption handling: stop any active speech before starting to listen
    await _ttsService.stop();

    setState(() {
      _state = VoiceState.listening;
      _liveTranscript = '';
      _assistantReply = '';
      _errorMessage = '';
      _actionSongs = [];
      _pendingActions = null;
      _pendingSongs = [];
    });

    final success = await _voiceService.startListening(
      onResult: (partialText) {
        if (!mounted || _isSubmitting) return;
        setState(() {
          _liveTranscript = partialText;
        });
      },
      onComplete: (finalText) {
        if (!mounted || _isSubmitting) return;
        _sendTranscriptToAssistant(finalText);
      },
      onError: (errorMsg) {
        if (!mounted || _isSubmitting) return;
        setState(() {
          _state = VoiceState.error;
          _errorMessage = errorMsg;
        });
      },
    );

    if (!success && mounted && _state != VoiceState.error) {
      setState(() {
        _state = VoiceState.error;
        _errorMessage = LanguageService().text(
          'Không thể bật Micro. Bạn vui lòng kiểm tra quyền ứng dụng.',
          'Could not enable Microphone. Please check app permissions.',
        );
      });
    }
  }

  Future<void> _stopAndSubmit() async {
    if (_isSubmitting) return;
    await _voiceService.stopListening();
    if (_liveTranscript.trim().length >= 2) {
      _sendTranscriptToAssistant(_liveTranscript.trim());
    } else if (mounted) {
      setState(() {
        _state = VoiceState.error;
        _errorMessage = LanguageService().text(
          'Chưa nghe rõ câu nói. Bạn hãy bấm Micro thử lại nhé!',
          'Could not hear clearly. Please tap the Mic to try again!',
        );
      });
    }
  }

  Future<void> _sendTranscriptToAssistant(String prompt) async {
    final cleanPrompt = prompt.trim();
    if (cleanPrompt.length < 2 || _isSubmitting || !mounted) return;

    _isSubmitting = true;
    _voiceService.stopListening();
    await _ttsService.stop();

    setState(() {
      _state = VoiceState.processing;
      _liveTranscript = cleanPrompt;
    });

    debugPrint('[VoiceAiDjSheet] Sending STT prompt to AI: "$cleanPrompt"');

    final token = await AuthService.getToken();

    if (token == null || token.isEmpty) {
      if (!mounted) return;
      setState(() {
        _state = VoiceState.error;
        _errorMessage = LanguageService().text(
          'Vui lòng đăng nhập để dùng trợ lý giọng nói AI.',
          'Please sign in to use the AI voice assistant.',
        );
        _isSubmitting = false;
      });
      return;
    }

    try {
      final response = await http.post(
        Uri.parse(ApiConfig.assistantMessagesEndpoint),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: json.encode({
          'prompt': cleanPrompt,
          'scope': 'mood',
          'mode': 'voice',
          if (widget.conversationId != null) 'conversationId': widget.conversationId,
        }),
      ).timeout(const Duration(seconds: 60));

      final data = json.decode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        final responseData = data['data'] as Map? ?? {};
        final assistantText = responseData['assistantMessage']?.toString() ??
            (responseData['messages'] is List && (responseData['messages'] as List).isNotEmpty
                ? (responseData['messages'] as List).last['content']?.toString() ?? ''
                : '');

        final responseSongs = (responseData['songs'] as List? ?? [])
            .whereType<Map>()
            .map((item) => Song.fromJson(Map<String, dynamic>.from(item)))
            .toList();

        final actions = responseData['clientActions'] as List?;

        _pendingActions = actions;
        _pendingSongs = responseSongs;

        final cleanReply = assistantText.isNotEmpty
            ? assistantText
            : LanguageService().text(
                'Đã nhận lệnh thành công!',
                'Command received!',
              );

        debugPrint('[VoiceAiDjSheet] Received AI Response text: "$cleanReply"');

        if (!mounted) return;
        setState(() {
          _state = VoiceState.speaking;
          _assistantReply = cleanReply;
          _actionSongs = responseSongs;
        });

        // Sequential rule: AI speaks response first via TTS
        await _ttsService.speak(cleanReply);
      } else {
        if (!mounted) return;
        setState(() {
          _state = VoiceState.error;
          _errorMessage = data['message'] ??
              LanguageService().text(
                'Rất tiếc, AI chưa thể xử lý yêu cầu lúc này.',
                'Sorry, AI could not process your request right now.',
              );
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _state = VoiceState.error;
        _errorMessage = LanguageService().text(
          'Lỗi kết nối mạng. Vui lòng thử lại sau.',
          'Network connection error. Please try again later.',
        );
      });
    } finally {
      if (mounted) {
        setState(() => _isSubmitting = false);
      }
    }
  }

  bool get _hasPlayAction {
    final actions = _pendingActions;
    if (actions != null && actions.isNotEmpty) {
      final hasAction = actions.any((a) {
        final type = (a is Map ? a['type'] : null)?.toString().toUpperCase();
        return type == 'PLAY_SONG' ||
            type == 'LOAD_PLAYLIST' ||
            type == 'PLAY_PLAYLIST';
      });
      if (hasAction) return true;
    }

    if (_pendingSongs.isNotEmpty) {
      final replyLower = _assistantReply.toLowerCase();
      if (replyLower.contains('đang phát') ||
          replyLower.contains('dang phat') ||
          replyLower.contains('đang bật') ||
          replyLower.contains('dang bat') ||
          replyLower.contains('thưởng thức nhé') ||
          replyLower.contains('mình đang phát') ||
          replyLower.contains('mình đang bật')) {
        return true;
      }
    }

    return false;
  }

  /// Triggered when TTS completes speaking or user skips speaking
  void _handleTtsCompleted() {
    if (!mounted || _state != VoiceState.speaking) return;
    setState(() {
      _state = VoiceState.responding;
    });

    // All voice entry points share this sheet, including the home player.
    if (_pendingActions?.whereType<Map>().any(handleAssistantPlayerControl) == true) {
      Navigator.of(context).pop();
      return;
    }
    if (_hasPlayAction) {
      // Execute music actions ONLY when AI actually decided to play music!
      if (widget.onExecuteActions != null) {
        widget.onExecuteActions!(_pendingActions, _pendingSongs);
      }
    } else {
      // AI asked a question or offered choices without playing:
      // DO NOT play music! Wait for user to answer!
      // Auto-rearm microphone after a brief pause so user can answer seamlessly!
      Future.delayed(const Duration(milliseconds: 600), () {
        if (mounted && _state == VoiceState.responding) {
          _startVoiceSession();
        }
      });
    }
  }

  /// Allows user to skip the remaining speech and immediately start music
  Future<void> _skipVoiceAndPlay() async {
    await _ttsService.stop();
    _handleTtsCompleted();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final sheetBg = isDark
        ? AppColors.darkSurface.withValues(alpha: 0.96)
        : AppColors.lightSurface;
    final borderColor = isDark
        ? Colors.white.withValues(alpha: 0.1)
        : AppColors.lightBorder;
    final textPrimary = isDark ? Colors.white : AppColors.lightTextPrimary;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
      decoration: BoxDecoration(
        color: sheetBg,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        border: Border.all(color: borderColor),
      ),
      child: SafeArea(
        child: SingleChildScrollView(
          physics: const BouncingScrollPhysics(),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Top Drag Handle Indicator
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: isDark ? Colors.white30 : Colors.black12,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            const SizedBox(height: 20),

            // Header Title
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    const RiveAudioVisualizer(
                      isPlaying: true,
                      barCount: 4,
                      width: 22,
                      height: 18,
                      color: AppColors.secondary,
                    ),
                    const SizedBox(width: 8),
                    Text(
                      'MusicFlow Voice AI DJ',
                      style: TextStyle(
                        color: textPrimary,
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ),
                IconButton(
                  icon: Icon(Icons.close, color: isDark ? Colors.white70 : AppColors.lightTextSecondary),
                  onPressed: () {
                    _ttsService.stop();
                    _voiceService.cancelListening();
                    Navigator.pop(context);
                  },
                ),
              ],
            ),
            const SizedBox(height: 24),

            // Main Content Area based on State
            _buildStateContent(),

            const SizedBox(height: 28),

            // Bottom Action Controls
            _buildActionControls(),
          ],
        ),
      ),
    ),
  );
}

  Widget _buildStateContent() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textPrimary = isDark ? Colors.white : AppColors.lightTextPrimary;
    final textSecondary = isDark ? Colors.white70 : AppColors.lightTextSecondary;
    final cardBg = isDark
        ? Colors.white.withValues(alpha: 0.05)
        : AppColors.lightBackground;
    final cardBorder = isDark ? Colors.white10 : AppColors.lightBorder;
    final accentCyan = isDark ? AppColors.secondary : const Color(0xFF0891B2);

    switch (_state) {
      case VoiceState.listening:
        return Column(
          children: [
            ScaleTransition(
              scale: _pulseAnimation,
              child: Container(
                width: 84,
                height: 84,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: const LinearGradient(
                    colors: [
                      AppColors.primary,
                      AppColors.secondary,
                    ],
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.secondary.withValues(alpha: 0.4),
                      blurRadius: 20,
                      spreadRadius: 4,
                    ),
                  ],
                ),
                child: const Icon(Icons.mic, color: Colors.white, size: 40),
              ),
            ),
            const SizedBox(height: 20),
            Text(
              LanguageService().text(
                'Đang lắng nghe giọng nói của bạn...',
                'Listening to your voice...',
              ),
              style: TextStyle(color: textSecondary, fontSize: 14),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: cardBorder),
              ),
              child: Text(
                _liveTranscript.isNotEmpty
                    ? '"$_liveTranscript"'
                    : LanguageService().text(
                        'Hãy nói: "Bật nhạc chill", "Phát bài Sơn Tùng"...',
                        'Try saying: "Play chill music", "Play a pop song"...',
                      ),
                style: TextStyle(
                  color: _liveTranscript.isNotEmpty
                      ? textPrimary
                      : (isDark ? Colors.white38 : AppColors.lightTextSecondary),
                  fontSize: 15,
                  fontStyle: FontStyle.italic,
                ),
                textAlign: TextAlign.center,
              ),
            ),
          ],
        );

      case VoiceState.processing:
        return Column(
          children: [
            ScaleTransition(
              scale: _pulseAnimation,
              child: SizedBox(
                width: 88,
                height: 88,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Container(
                      width: 78,
                      height: 78,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: const LinearGradient(
                          colors: [AppColors.primary, AppColors.secondary],
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: AppColors.primary.withValues(alpha: 0.45),
                            blurRadius: 22,
                            spreadRadius: 4,
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.auto_awesome_rounded,
                        color: Colors.white,
                        size: 36,
                      ),
                    ),
                    const SizedBox(
                      width: 88,
                      height: 88,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.5,
                        valueColor: AlwaysStoppedAnimation<Color>(
                          AppColors.secondary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 18),
            Text(
              LanguageService().text(
                'AI DJ đang xử lý yêu cầu...',
                'AI DJ is processing your request...',
              ),
              style: TextStyle(
                color: accentCyan,
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 12),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: cardBorder),
              ),
              child: Text(
                '"${_liveTranscript.trim()}"',
                style: TextStyle(
                  color: textSecondary,
                  fontSize: 14,
                  fontStyle: FontStyle.italic,
                ),
                textAlign: TextAlign.center,
              ),
            ),
            const SizedBox(height: 14),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                minHeight: 3,
                backgroundColor: isDark ? Colors.white12 : AppColors.lightBorder,
                valueColor: AlwaysStoppedAnimation<Color>(accentCyan),
              ),
            ),
          ],
        );

      case VoiceState.speaking:
        return Column(
          children: [
            ScaleTransition(
              scale: _pulseAnimation,
              child: Container(
                width: 80,
                height: 80,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: const LinearGradient(
                    colors: [AppColors.secondary, AppColors.primary],
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.secondary.withValues(alpha: 0.5),
                      blurRadius: 24,
                      spreadRadius: 6,
                    ),
                  ],
                ),
                child: const Icon(Icons.volume_up_rounded, color: Colors.white, size: 40),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const RiveAudioVisualizer(
                  isPlaying: true,
                  barCount: 4,
                  width: 24,
                  height: 16,
                  color: AppColors.secondary,
                ),
                const SizedBox(width: 8),
                Text(
                  LanguageService().text(
                    'AI DJ đang nói...',
                    'AI DJ is speaking...',
                  ),
                  style: const TextStyle(
                    color: AppColors.secondary,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: isDark ? 0.15 : 0.08),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.secondary.withValues(alpha: 0.4)),
              ),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 180),
                child: SingleChildScrollView(
                  physics: const BouncingScrollPhysics(),
                  child: Text(
                    _assistantReply,
                    style: TextStyle(color: textPrimary, fontSize: 15, height: 1.4),
                    textAlign: TextAlign.center,
                  ),
                ),
              ),
            ),
            if (_hasPlayAction && _actionSongs.isNotEmpty) ...[
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.music_note, color: Colors.greenAccent, size: 18),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      LanguageService().text(
                        'Sẽ phát ${_actionSongs.length} bài hát sau khi nói xong',
                        'Will play ${_actionSongs.length} songs after speaking',
                      ),
                      style: const TextStyle(color: Colors.greenAccent, fontSize: 13),
                    ),
                  ),
                ],
              ),
            ] else if (!_hasPlayAction && _assistantReply.isNotEmpty) ...[
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.mic, color: AppColors.secondary, size: 18),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      LanguageService().text(
                        'Sẽ tự động lắng nghe câu trả lời của bạn',
                        'Will automatically listen for your reply',
                      ),
                      style: const TextStyle(color: AppColors.secondary, fontSize: 13),
                    ),
                  ),
                ],
              ),
            ],
          ],
        );

      case VoiceState.responding:
        return Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: isDark ? 0.15 : 0.08),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.primary.withValues(alpha: 0.3)),
              ),
              child: Column(
                children: [
                  Row(
                    children: [
                      Icon(Icons.auto_awesome, color: accentCyan, size: 20),
                      const SizedBox(width: 8),
                      Text(
                        LanguageService().text(
                          'Phản hồi từ AI DJ:',
                          'Response from AI DJ:',
                        ),
                        style: TextStyle(
                          color: accentCyan,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 180),
                    child: SingleChildScrollView(
                      physics: const BouncingScrollPhysics(),
                      child: Text(
                        _assistantReply,
                        style: TextStyle(color: textPrimary, fontSize: 15, height: 1.4),
                        textAlign: TextAlign.left,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (_hasPlayAction && _actionSongs.isNotEmpty) ...[
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.music_note, color: Colors.greenAccent, size: 18),
                  const SizedBox(width: 6),
                  Text(
                    LanguageService().text(
                      'Đang phát ${_actionSongs.length} bài hát được gợi ý',
                      'Playing ${_actionSongs.length} recommended songs',
                    ),
                    style: const TextStyle(color: Colors.greenAccent, fontSize: 13),
                  ),
                ],
              ),
            ] else if (!_hasPlayAction && _assistantReply.isNotEmpty) ...[
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.mic, color: AppColors.secondary, size: 18),
                  const SizedBox(width: 6),
                  Text(
                    _state == VoiceState.listening
                        ? LanguageService().text(
                            'Đang lắng nghe câu trả lời của bạn...',
                            'Listening for your reply...',
                          )
                        : LanguageService().text(
                            'Sẵn sàng nghe câu trả lời của bạn',
                            'Ready to hear your reply',
                          ),
                    style: const TextStyle(color: AppColors.secondary, fontSize: 13),
                  ),
                ],
              ),
            ],
          ],
        );

      case VoiceState.error:
        final isQuotaError = _errorMessage.contains('lượt AI') || _errorMessage.contains('Gói PLUS');
        return Column(
          children: [
            Icon(
              isQuotaError ? Icons.smart_toy_rounded : Icons.error_outline,
              color: isQuotaError ? const Color(0xFF8B5CF6) : AppColors.accentPink,
              size: 48,
            ),
            const SizedBox(height: 12),
            Text(
              _errorMessage.isNotEmpty
                  ? _errorMessage
                  : LanguageService().text(
                      'Đã xảy ra lỗi không xác định.',
                      'An unknown error occurred.',
                    ),
              style: TextStyle(color: textPrimary, fontSize: 14),
              textAlign: TextAlign.center,
            ),
            if (isQuotaError) ...[
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: () {
                  Navigator.pop(context);
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const PremiumScreen()),
                  );
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                child: Text(
                  LanguageService().text(
                    'Nâng cấp Gói PLUS ngay',
                    'Upgrade to PLUS now',
                  ),
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ],
        );

      case VoiceState.idle:
        return const SizedBox.shrink();
    }
  }

  Widget _buildActionControls() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cancelTextColor = isDark ? Colors.white70 : AppColors.lightTextSecondary;
    final cancelBorderColor = isDark ? Colors.white24 : AppColors.lightBorder;

    if (_state == VoiceState.listening) {
      return Row(
        children: [
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () {
                _voiceService.cancelListening();
                Navigator.pop(context);
              },
              icon: Icon(Icons.close, color: cancelTextColor),
              label: Text(
            LanguageService().text('Hủy', 'Cancel'),
            style: TextStyle(color: cancelTextColor),
          ),
              style: OutlinedButton.styleFrom(
                side: BorderSide(color: cancelBorderColor),
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: ElevatedButton.icon(
              onPressed: _stopAndSubmit,
              icon: const Icon(Icons.send, color: Colors.white),
              label: Text(
                LanguageService().text('Gửi', 'Send'),
                style: const TextStyle(color: Colors.white),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
        ],
      );
    }

    if (_state == VoiceState.speaking) {
      return Row(
        children: [
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () {
                _ttsService.stop();
                _startVoiceSession();
              },
              icon: const Icon(Icons.mic, color: AppColors.secondary),
              label: Text(
                LanguageService().text('Nói câu khác', 'Speak again'),
                style: const TextStyle(color: AppColors.secondary),
              ),
              style: OutlinedButton.styleFrom(
                side: const BorderSide(color: AppColors.secondary),
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: ElevatedButton.icon(
              onPressed: _skipVoiceAndPlay,
              icon: const Icon(Icons.fast_forward_rounded, color: Colors.white),
              label: Text(
                LanguageService().text('Nghe nhạc ngay', 'Play now'),
                style: const TextStyle(color: Colors.white),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
        ],
      );
    }

    if (_state == VoiceState.processing) {
      return SizedBox(
        width: double.infinity,
        child: OutlinedButton.icon(
          onPressed: () {
            _voiceService.cancelListening();
            _ttsService.stop();
            Navigator.pop(context);
          },
          icon: Icon(Icons.close, color: cancelTextColor),
          label: Text(
            LanguageService().text('Hủy', 'Cancel'),
            style: TextStyle(color: cancelTextColor),
          ),
          style: OutlinedButton.styleFrom(
            side: BorderSide(color: cancelBorderColor),
            padding: const EdgeInsets.symmetric(vertical: 14),
          ),
        ),
      );
    }

    if (_state == VoiceState.error) {
      return SizedBox(
        width: double.infinity,
        child: ElevatedButton.icon(
          onPressed: _startVoiceSession,
          icon: const Icon(Icons.refresh, color: Colors.white),
          label: Text(
            LanguageService().text('Thử nói lại', 'Try again'),
            style: const TextStyle(color: Colors.white),
          ),
          style: ElevatedButton.styleFrom(
            backgroundColor: AppColors.primary,
            padding: const EdgeInsets.symmetric(vertical: 14),
          ),
        ),
      );
    }

    if (_state == VoiceState.responding) {
      return Row(
        children: [
          Expanded(
            child: OutlinedButton.icon(
              onPressed: _startVoiceSession,
              icon: const Icon(Icons.mic, color: AppColors.secondary),
              label: Text(
                LanguageService().text('Nói tiếp', 'Continue'),
                style: const TextStyle(color: AppColors.secondary),
              ),
              style: OutlinedButton.styleFrom(
                side: const BorderSide(color: AppColors.secondary),
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: ElevatedButton(
              onPressed: () => Navigator.pop(context),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
              child: Text(
                LanguageService().text('Đóng', 'Close'),
                style: const TextStyle(color: Colors.white),
              ),
            ),
          ),
        ],
      );
    }

    return const SizedBox.shrink();
  }
}
