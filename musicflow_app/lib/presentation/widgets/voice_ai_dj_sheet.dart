import 'dart:async';
import 'package:flutter/material.dart';
import '../../data/services/assistant_api_service.dart';
import '../../core/audio/assistant_player_control.dart';
import '../../core/audio/global_audio_state.dart';
import '../../core/services/language_service.dart';
import '../../core/services/tts_service.dart';
import '../../core/services/voice_assistant_service.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models/song_model.dart';
import 'rive/rive_audio_visualizer.dart';
import '../screens/premium/premium_screen.dart';

enum VoiceState { idle, listening, ready, processing, speaking, responding, error }

class VoiceAiDjSheet extends StatefulWidget {
  final void Function(List<Song>, {int startIndex}) onPlayAll;
  final VoiceAssistantService? voiceService;
  final TtsService? ttsService;
  final String? conversationId;
  final String scope;
  final ValueChanged<String>? onSaved;

  const VoiceAiDjSheet({
    super.key,
    required this.onPlayAll,
    this.voiceService,
    this.ttsService,
    this.conversationId,
    this.scope = 'mood',
    this.onSaved,
  });

  static Future<void> show(
    BuildContext context, {
    void Function(List<Song>, {int startIndex})? onPlayAll,
    String? conversationId,
    String scope = 'mood',
    ValueChanged<String>? onSaved,
  }) async {
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => VoiceAiDjSheet(
        onPlayAll: onPlayAll ?? GlobalAudioState().playPlaylist,
        conversationId: conversationId,
        scope: scope,
        onSaved: onSaved,
      ),
    );
  }

  @override
  State<VoiceAiDjSheet> createState() => _VoiceAiDjSheetState();
}

class _VoiceAiDjSheetState extends State<VoiceAiDjSheet>
    with SingleTickerProviderStateMixin {
  late final _voiceService = widget.voiceService ?? VoiceAssistantService();
  late final _ttsService = widget.ttsService ?? TtsService();

  VoiceState _state = VoiceState.idle;
  String _liveTranscript = '';
  String _assistantReply = '';
  String _errorMessage = '';
  List<Song> _actionSongs = [];
  bool _isSubmitting = false;
  final _turn = AssistantTurn();
  late String? _conversationId = widget.conversationId;

  List<dynamic>? _pendingActions;
  int _startIndex = 0;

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
    _ttsService.onCompletion = null;
    _ttsService.onError = null;
    _voiceService.cancelListening();
    _ttsService.stop();
    super.dispose();
  }

  Future<void> _startVoiceSession({String prefix = ''}) async {
    if (!mounted || _isSubmitting) return;

    // Interruption handling: stop any active speech before starting to listen
    _state = VoiceState.idle;
    await _ttsService.stop();
    if (!mounted) return;

    setState(() {
      _state = VoiceState.listening;
      _liveTranscript = prefix;
      _assistantReply = '';
      _errorMessage = '';
      _actionSongs = [];
      _pendingActions = null;
      _startIndex = 0;
    });

    final success = await _voiceService.startListening(
      pauseFor: const Duration(seconds: 5),
      listenFor: const Duration(seconds: 60),
      onResult: (partialText) {
        if (!mounted || _state != VoiceState.listening || partialText.trim().isEmpty) return;
        setState(() {
          _liveTranscript = '$prefix $partialText'.trim();
        });
      },
      onComplete: (finalText) {
        if (!mounted || _state != VoiceState.listening) return;
        setState(() {
          _liveTranscript = '$prefix $finalText'.trim();
          _state = VoiceState.ready;
        });
      },
      onError: (errorMsg) {
        if (!mounted || _isSubmitting || _state != VoiceState.listening) return;
        setState(() {
          if (_liveTranscript.trim().isNotEmpty) {
            _state = VoiceState.ready;
            return;
          }
          _state = VoiceState.error;
          _errorMessage = errorMsg;
        });
      },
    );

    if (!success && mounted && _state == VoiceState.listening) {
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
    final prompt = _liveTranscript.trim();
    if (_isSubmitting || prompt.isEmpty) return;

    // Claim this turn before stopping the mic, which can emit a final result.
    setState(() {
      _isSubmitting = true;
      _state = VoiceState.processing;
    });
    final onSaved = widget.onSaved;
    try {
      await _voiceService.cancelListening();
      if (!mounted) return;
      final result = await AssistantApiService.sendMessage(
        prompt: prompt,
        conversationId: _conversationId,
        scope: widget.scope,
        voice: true,
        requestId: _turn.begin(prompt, _conversationId),
      );
      if (result.success) {
        _turn.reset();
        _conversationId = result.conversationId;
        if (_conversationId != null) onSaved?.call(_conversationId!);
      }
      if (!mounted) return;
      if (!result.success) {
        setState(() {
          _state = VoiceState.error;
          _errorMessage = result.message;
        });
        return;
      }

      _pendingActions = result.clientActions;
      final queue = result.voiceQueue;
      setState(() {
        _state = VoiceState.speaking;
        _assistantReply = result.assistantMessage!.content;
        _actionSongs = queue.songs;
        _startIndex = queue.startIndex;
      });
      final readSummary = _hasPlayAction && result.clientActions
          .whereType<Map>().any((action) => action['type'] == 'SHOW_SEARCH_RESULTS');
      final speech = readSummary
          ? LanguageService().text(
              'Mình tìm thấy ${_actionSongs.length} bài. Mình sẽ phát ${_actionSongs[_startIndex].title} trước nhé.',
              'Found ${_actionSongs.length} tracks. Playing ${_actionSongs[_startIndex].title} first.',
            )
          : _assistantReply;
      unawaited(_ttsService.speak(speech).catchError((Object _) {
        _handleTtsCompleted();
      }));
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _state = VoiceState.error;
        _errorMessage = LanguageService().text(
          'Không thể xử lý giọng nói. Vui lòng thử lại.',
          'Could not process voice input. Please try again.',
        );
      });
    } finally {
      _isSubmitting = false;
    }
  }

  bool get _hasPlayAction => _actionSongs.isNotEmpty;

  // Claim the reply before stopping TTS. Some engines report completion on stop.
  Future<void> _handleTtsCompleted({bool skip = false}) async {
    if (!mounted || _state != VoiceState.speaking ||
        ModalRoute.of(context)?.isCurrent != true) {
      return;
    }
    setState(() => _state = VoiceState.responding);
    if (skip) await _ttsService.stop();
    if (!mounted || _state != VoiceState.responding ||
        ModalRoute.of(context)?.isCurrent != true) {
      return;
    }

    if (_pendingActions?.whereType<Map>().any(handleAssistantPlayerControl) == true) {
      Navigator.of(context).pop();
      return;
    }
    if (_hasPlayAction) {
      Navigator.of(context).pop();
      widget.onPlayAll(_actionSongs, startIndex: _startIndex);
      return;
    }

    await Future<void>.delayed(const Duration(milliseconds: 600));
    if (mounted && _state == VoiceState.responding &&
        ModalRoute.of(context)?.isCurrent == true) {
      _startVoiceSession();
    }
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
                    _state = VoiceState.idle;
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
      case VoiceState.ready:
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
              _state == VoiceState.ready
                  ? LanguageService().text('Bấm Gửi để hỏi AI', 'Tap Send to ask AI')
                  : LanguageService().text(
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
            if (_hasPlayAction) ...[
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.music_note, color: Colors.greenAccent, size: 18),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      LanguageService().text(
                        'Đọc xong sẽ đóng cửa sổ và phát nhạc',
                        'Will close and play music after speaking',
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

    if (_state == VoiceState.listening || _state == VoiceState.ready) {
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
          if (_state == VoiceState.ready)
            IconButton(
              tooltip: LanguageService().text('Nói tiếp', 'Continue speaking'),
              onPressed: () => _startVoiceSession(prefix: _liveTranscript),
              icon: const Icon(Icons.mic),
            )
          else
            const SizedBox(width: 12),
          Expanded(
            child: ElevatedButton.icon(
              onPressed: _liveTranscript.trim().isEmpty ? null : _stopAndSubmit,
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
              onPressed: _startVoiceSession,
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
              onPressed: () => _handleTtsCompleted(skip: true),
              icon: const Icon(Icons.fast_forward_rounded, color: Colors.white),
              label: Text(
                _hasPlayAction
                    ? LanguageService().text('Nghe nhạc ngay', 'Play now')
                    : LanguageService().text('Bỏ qua', 'Skip'),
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
