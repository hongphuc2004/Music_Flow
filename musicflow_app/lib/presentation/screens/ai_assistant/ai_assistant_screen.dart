import 'package:flutter/material.dart';
import 'package:musicflow_app/core/audio/global_audio_state.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/core/theme/app_theme.dart';
import 'package:musicflow_app/core/utils/app_toast.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/data/services/assistant_api_service.dart';
import 'package:musicflow_app/presentation/screens/premium/premium_screen.dart';
import 'package:musicflow_app/presentation/widgets/voice_ai_dj_sheet.dart';
import 'package:url_launcher/url_launcher.dart';

class AiAssistantScreen extends StatefulWidget {
  final Function(Song)? onSongTap;
  final Function(List<Song>, {int startIndex})? onPlayAll;

  const AiAssistantScreen({
    super.key,
    this.onSongTap,
    this.onPlayAll,
  });

  @override
  State<AiAssistantScreen> createState() => _AiAssistantScreenState();
}

class _AiAssistantScreenState extends State<AiAssistantScreen>
    with WidgetsBindingObserver {
  final TextEditingController _textController = TextEditingController();
  final ScrollController _scrollController = ScrollController();
  final GlobalAudioState _globalAudioState = GlobalAudioState();

  List<AssistantMessage> _messages = [];
  List<AssistantConversation> _conversations = [];
  String? _activeConversationId;
  AssistantQuota? _quota;
  bool _isLoading = false;
  bool _isSending = false;

  List<String> get _quickPrompts => [
    LanguageService().text(
      'Gợi ý playlist nhạc chill thư giãn cuối tuần',
      'Suggest a chill weekend relaxation playlist',
    ),
    LanguageService().text(
      'Nhạc tập trung học tập & làm việc năng suất',
      'Focus music for studying & productive work',
    ),
    LanguageService().text(
      'Tìm những bài hát hay nhất của Khang Việt',
      'Find the best songs by Khang Viet',
    ),
    LanguageService().text(
      'Nhạc acoustic nhẹ nhàng lúc trời mưa',
      'Gentle acoustic music for a rainy day',
    ),
    LanguageService().text(
      'Tạo playlist nhạc sôi động cho buổi tập gym',
      'Create an energetic playlist for gym workout',
    ),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadInitialData();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      AssistantApiService.getQuota().then((q) {
        if (mounted && q != null) setState(() => _quota = q);
      });
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _textController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _loadInitialData() async {
    setState(() => _isLoading = true);

    try {
      final results = await Future.wait([
        AssistantApiService.getQuota(),
        AssistantApiService.getConversations(),
      ]);

      if (mounted) {
        setState(() {
          _quota = results[0] as AssistantQuota?;
          _conversations = results[1] as List<AssistantConversation>;
          _isLoading = false;
        });

        // Tự động tải cuộc hội thoại gần nhất nếu có
        if (_conversations.isNotEmpty) {
          _selectConversation(_conversations.first.id);
        }
      }
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _selectConversation(String conversationId) async {
    setState(() {
      _activeConversationId = conversationId;
      _isLoading = true;
    });

    try {
      final msgs = await AssistantApiService.getConversationMessages(conversationId);
      if (mounted) {
        setState(() {
          _messages = msgs;
          _isLoading = false;
        });
        _scrollToBottom();
      }
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _startNewConversation() {
    setState(() {
      _activeConversationId = null;
      _messages = [];
    });
  }

  Future<void> _sendMessage(String text) async {
    final cleanText = text.trim();
    if (cleanText.isEmpty || _isSending) return;

    _textController.clear();

    // Thêm tin nhắn tạm thời của user
    final tempUserMsg = AssistantMessage(
      id: 'temp-user-${DateTime.now().millisecondsSinceEpoch}',
      role: 'user',
      content: cleanText,
      createdAt: DateTime.now(),
    );

    setState(() {
      _messages.add(tempUserMsg);
      _isSending = true;
    });
    _scrollToBottom();

    try {
      final res = await AssistantApiService.sendMessage(
        prompt: cleanText,
        conversationId: _activeConversationId,
      );

      if (res.success && res.assistantMessage != null) {
        if (mounted) {
          setState(() {
            _activeConversationId = res.conversationId;
            _messages.add(res.assistantMessage!);
            _isSending = false;
          });
          _scrollToBottom();

          // Thực thi smart clientActions nếu có hoặc auto-play theo ý định yêu cầu
          _handleClientActions(res, userPrompt: cleanText);

          // Cập nhật lại quota và danh sách hội thoại
          AssistantApiService.getQuota().then((q) {
            if (mounted && q != null) setState(() => _quota = q);
          });
          AssistantApiService.getConversations().then((convs) {
            if (mounted) setState(() => _conversations = convs);
          });
        }
      } else {
        if (mounted) {
          setState(() => _isSending = false);
          if (res.isQuotaExceeded) {
            _showQuotaExceededSheet();
          } else {
            AppToast.showError(context, res.message);
          }
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isSending = false);
        AppToast.showError(
          context,
          LanguageService().text(
            'Lỗi gửi tin nhắn: $e',
            'Error sending message: $e',
          ),
        );
      }
    }
  }

  void _handleClientActions(AssistantSendResult res, {String? userPrompt}) {
    bool hasHandledPlayback = false;

    if (res.clientActions.isNotEmpty) {
      for (final action in res.clientActions) {
        if (action is! Map) continue;
        final type = action['type']?.toString().toUpperCase();
        final payload = action['payload'];

        if (type == 'PLAY_SONG') {
          Song? targetSong;
          if (payload is Map && payload['song'] is Map) {
            try {
              targetSong = Song.fromJson(Map<String, dynamic>.from(payload['song']));
            } catch (_) {}
          }
          targetSong ??= res.songs.isNotEmpty ? res.songs.first : null;

          if (targetSong != null) {
            if (res.songs.isNotEmpty) {
              final idx = res.songs.indexWhere((s) => s.id == targetSong!.id);
              _playAllSongs(res.songs, startIndex: idx >= 0 ? idx : 0);
            } else {
              _playSong(targetSong);
            }
            hasHandledPlayback = true;
            break;
          }
        } else if (type == 'LOAD_PLAYLIST' || type == 'PLAY_PLAYLIST') {
          List<Song> playlistSongs = [];
          if (payload is Map && payload['songs'] is List) {
            playlistSongs = (payload['songs'] as List)
                .whereType<Map>()
                .map((m) => Song.fromJson(Map<String, dynamic>.from(m)))
                .toList();
          }
          if (playlistSongs.isEmpty) {
            playlistSongs = res.songs;
          }

          if (playlistSongs.isNotEmpty) {
            _playAllSongs(playlistSongs, startIndex: 0);
            hasHandledPlayback = true;
            break;
          }
        } else if (type == 'PAUSE_SONG' || type == 'PAUSE') {
          _globalAudioState.audioService.pause();
          hasHandledPlayback = true;
          break;
        } else if (type == 'RESUME_SONG' || type == 'RESUME' || type == 'PLAY') {
          _globalAudioState.audioService.resume();
          hasHandledPlayback = true;
          break;
        } else if (type == 'NEXT_SONG' || type == 'NEXT') {
          _globalAudioState.playNext();
          hasHandledPlayback = true;
          break;
        } else if (type == 'PREV_SONG' || type == 'PREVIOUS_SONG') {
          _globalAudioState.playPrevious();
          hasHandledPlayback = true;
          break;
        } else if (type == 'ADD_TO_QUEUE') {
          final songsToAdd = res.songs;
          for (final s in songsToAdd) {
            _globalAudioState.addToQueue(s, playNext: false);
          }
          AppToast.showInfo(
            context,
            LanguageService().text(
              'Đã thêm ${songsToAdd.length} bài hát vào danh sách phát',
              'Added ${songsToAdd.length} songs to queue',
            ),
          );
          hasHandledPlayback = true;
          break;
        }
      }
    }

    // Auto-play Intent Fallback:
    // Nếu chưa kích hoạt qua clientActions nhưng res.songs có bài hát
    // và người dùng hoặc câu trả lời của AI thể hiện ý định phát nhạc
    if (!hasHandledPlayback && res.songs.isNotEmpty) {
      final promptLower = (userPrompt ?? '').toLowerCase();
      final aiContentLower = (res.assistantMessage?.content ?? '').toLowerCase();

      final isPlayIntent = promptLower.contains('phát') ||
          promptLower.contains('phat') ||
          promptLower.contains('bật') ||
          promptLower.contains('bat') ||
          promptLower.contains('mở') ||
          promptLower.contains('mo') ||
          promptLower.contains('nghe') ||
          promptLower.contains('play') ||
          promptLower.contains('chơi') ||
          promptLower.contains('choi') ||
          aiContentLower.contains('đang phát') ||
          aiContentLower.contains('dang phat') ||
          aiContentLower.contains('đang bật') ||
          aiContentLower.contains('dang bat') ||
          aiContentLower.contains('thưởng thức nhé') ||
          aiContentLower.contains('thuong thuc') ||
          aiContentLower.contains('mình đang phát') ||
          aiContentLower.contains('mình đang bật');

      if (isPlayIntent) {
        _playAllSongs(res.songs, startIndex: 0);
      }
    }
  }

  void _playSong(Song song) {
    if (widget.onSongTap != null) {
      widget.onSongTap!(song);
    } else {
      _globalAudioState.playSong(song);
    }
  }

  void _playAllSongs(List<Song> songs, {int startIndex = 0}) {
    if (songs.isEmpty) return;
    if (widget.onPlayAll != null) {
      widget.onPlayAll!(songs, startIndex: startIndex);
    } else {
      _globalAudioState.playPlaylist(songs, startIndex: startIndex);
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent + 120,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _openVoiceInput() {
    VoiceAiDjSheet.show(
      context,
      conversationId: _activeConversationId,
      onExecuteActions: (actions, songs) {
        if (actions == null || actions.isEmpty) return;
        final hasPlay = actions.any((a) {
          final type = (a is Map ? a['type'] : null)?.toString().toUpperCase();
          return type == 'PLAY_SONG' || type == 'LOAD_PLAYLIST' || type == 'PLAY_PLAYLIST';
        });
        if (hasPlay && songs.isNotEmpty) {
          final isPlaylist = actions.any((a) {
            final type = (a is Map ? a['type'] : null)?.toString().toUpperCase();
            return type == 'LOAD_PLAYLIST' || type == 'PLAY_PLAYLIST';
          });
          if (isPlaylist) {
            _playAllSongs(songs);
          } else {
            _playSong(songs.first);
          }
        }

        // Tải lại tin nhắn mới từ cuộc hội thoại
        if (_activeConversationId != null) {
          _selectConversation(_activeConversationId!);
        } else {
          _loadInitialData();
        }
      },
    );
  }

  void _showConversationsHistorySheet() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final sheetBg = isDark ? const Color(0xFF140E26) : AppColors.lightSurface;
    final textPrimary = isDark ? Colors.white : AppColors.lightTextPrimary;
    final textSecondary = isDark ? Colors.white54 : AppColors.lightTextSecondary;
    final accentCyan = isDark ? const Color(0xFF00E5FF) : const Color(0xFF0891B2);
    final itemBg = isDark ? Colors.white.withOpacity(0.04) : AppColors.lightBackground;
    final itemBorder = isDark ? Colors.white.withOpacity(0.06) : AppColors.lightBorder;

    String? deletingId;
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (_) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => Container(
          height: MediaQuery.of(context).size.height * 0.65,
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        decoration: BoxDecoration(
          color: sheetBg,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: isDark ? Colors.white24 : Colors.black12,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  LanguageService().text(
                    'Lịch sử trò chuyện',
                    'Chat history',
                  ),
                  style: TextStyle(
                    color: textPrimary,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                TextButton.icon(
                  onPressed: () {
                    Navigator.pop(context);
                    _startNewConversation();
                  },
                  icon: Icon(Icons.add_rounded, size: 18, color: accentCyan),
                  label: Text(
                    LanguageService().text('Đoạn chat mới', 'New chat'),
                    style: TextStyle(color: accentCyan, fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Expanded(
              child: _conversations.isEmpty
                  ? Center(
                      child: Text(
                        LanguageService().text(
                          'Chưa có cuộc trò chuyện nào',
                          'No conversations yet',
                        ),
                        style: TextStyle(color: textSecondary),
                      ),
                    )
                  : ListView.builder(
                      itemCount: _conversations.length,
                      itemBuilder: (context, index) {
                        final conv = _conversations[index];
                        final isCurrent = conv.id == _activeConversationId;

                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          decoration: BoxDecoration(
                            color: isCurrent
                                ? AppColors.primary.withOpacity(isDark ? 0.18 : 0.10)
                                : itemBg,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: isCurrent
                                  ? AppColors.primary.withOpacity(0.4)
                                  : itemBorder,
                            ),
                          ),
                          child: ListTile(
                            leading: Icon(
                              Icons.chat_bubble_outline_rounded,
                              color: accentCyan,
                              size: 20,
                            ),
                            title: Text(
                              conv.title,
                              style: TextStyle(
                                color: isCurrent ? accentCyan : textPrimary,
                                fontWeight: isCurrent ? FontWeight.bold : FontWeight.normal,
                                fontSize: 14,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            trailing: deletingId == conv.id
                                ? const Padding(
                                    padding: EdgeInsets.all(12),
                                    child: SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(strokeWidth: 2),
                                    ),
                                  )
                                : IconButton(
                                    icon: Icon(
                                      Icons.delete_outline_rounded,
                                      color: isDark ? Colors.white38 : Colors.black38,
                                      size: 18,
                                    ),
                                    onPressed: () async {
                                      setSheetState(() => deletingId = conv.id);
                                      final success = await AssistantApiService.deleteConversation(conv.id);
                                      if (!mounted) return;
                                      if (success) {
                                        setSheetState(() {
                                          deletingId = null;
                                          _conversations.removeWhere((c) => c.id == conv.id);
                                        });
                                        setState(() {
                                          if (_activeConversationId == conv.id) {
                                            _startNewConversation();
                                          }
                                        });
                                        AppToast.showSuccess(
                                          context,
                                          LanguageService().text(
                                            'Đã xóa cuộc trò chuyện',
                                            'Conversation deleted',
                                          ),
                                        );
                                      } else {
                                        setSheetState(() => deletingId = null);
                                        AppToast.showError(
                                          context,
                                          LanguageService().text(
                                            'Không thể xóa cuộc trò chuyện',
                                            'Failed to delete conversation',
                                          ),
                                        );
                                      }
                                    },
                                  ),
                            onTap: () {
                              Navigator.pop(context);
                              _selectConversation(conv.id);
                            },
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
      ),
    );
  }

  void _showQuotaExceededSheet() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (_) => Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF160E2E) : AppColors.lightSurface,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFF59E0B).withOpacity(0.18),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.workspace_premium_rounded, color: Color(0xFFF59E0B), size: 36),
            ),
            const SizedBox(height: 16),
            Text(
              LanguageService().text(
                'Hết lượt yêu cầu AI hôm nay',
                'Daily AI request limit reached',
              ),
              style: TextStyle(
                color: isDark ? Colors.white : AppColors.lightTextPrimary,
                fontSize: 18,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              LanguageService().text(
                'Bạn đã sử dụng hết lượt yêu cầu AI miễn phí. Nâng cấp lên gói MusicFlow Premium để nhận thêm lượt trò chuyện và mở khóa AI 24/7.',
                'You have used all your free AI requests. Upgrade to MusicFlow Premium for more chats and 24/7 AI access.',
              ),
              textAlign: TextAlign.center,
              style: TextStyle(
                color: isDark ? Colors.white70 : AppColors.lightTextSecondary,
                fontSize: 13,
                height: 1.4,
              ),
            ),
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              height: 46,
              child: ElevatedButton(
                onPressed: () {
                  Navigator.pop(context);
                  Navigator.push(context, MaterialPageRoute(builder: (_) => const PremiumScreen()));
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFF59E0B),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                child: Text(
                  LanguageService().text(
                    'Nâng Cấp Premium Ngay',
                    'Upgrade to Premium Now',
                  ),
                  style: const TextStyle(color: Color(0xFF090D1A), fontWeight: FontWeight.w800, fontSize: 14),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFormattedMessageText(String text, TextStyle baseStyle) {
    final List<TextSpan> spans = [];
    final RegExp boldRegExp = RegExp(r'\*\*(.+?)\*\*');
    int lastEnd = 0;

    for (final match in boldRegExp.allMatches(text)) {
      if (match.start > lastEnd) {
        spans.add(TextSpan(text: text.substring(lastEnd, match.start)));
      }
      spans.add(
        TextSpan(
          text: match.group(1) ?? '',
          style: baseStyle.copyWith(fontWeight: FontWeight.w800),
        ),
      );
      lastEnd = match.end;
    }

    if (lastEnd < text.length) {
      spans.add(TextSpan(text: text.substring(lastEnd)));
    }

    if (spans.isEmpty) {
      return Text(text.replaceAll('**', ''), style: baseStyle);
    }
    return Text.rich(TextSpan(style: baseStyle, children: spans));
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bgColor = isDark ? AppColors.darkBackground : AppColors.lightBackground;
    final textPrimary = isDark ? Colors.white : AppColors.lightTextPrimary;
    final textSecondary = isDark ? Colors.white54 : AppColors.lightTextSecondary;
    final iconColor = isDark ? Colors.white70 : AppColors.lightTextPrimary;
    final accentCyan = isDark ? const Color(0xFF00E5FF) : const Color(0xFF0891B2);

    return Scaffold(
      backgroundColor: bgColor,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Row(
          children: [
            Container(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: isDark ? Colors.white.withOpacity(0.3) : AppColors.lightBorder,
                  width: 1.5,
                ),
              ),
              child: ClipOval(
                child: Image.asset(
                  'assets/images/ai_dj_icon.png',
                  width: 32,
                  height: 32,
                  fit: BoxFit.cover,
                ),
              ),
            ),
            const SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'MusicFlow AI',
                  style: TextStyle(color: textPrimary, fontWeight: FontWeight.w800, fontSize: 16),
                ),
                Row(
                  children: [
                    Container(
                      width: 6,
                      height: 6,
                      decoration: const BoxDecoration(
                        color: Color(0xFF10B981),
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 4),
                    Text(
                      LanguageService().text(
                        'Trợ lý âm nhạc 24/7',
                        '24/7 Music Assistant',
                      ),
                      style: TextStyle(color: textSecondary, fontSize: 10),
                    ),
                  ],
                ),
              ],
            ),
          ],
        ),
        actions: [
          // Quota Badge
          if (_quota != null)
            GestureDetector(
              onTap: () {
                Navigator.push(context, MaterialPageRoute(builder: (_) => const PremiumScreen()));
              },
              child: Container(
                margin: const EdgeInsets.symmetric(vertical: 12),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: _quota!.isPremium
                      ? const Color(0xFFF59E0B).withOpacity(0.18)
                      : (isDark ? Colors.white.withOpacity(0.08) : AppColors.lightSurface),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: _quota!.isPremium
                        ? const Color(0xFFF59E0B).withOpacity(0.4)
                        : (isDark ? Colors.white.withOpacity(0.12) : AppColors.lightBorder),
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _quota!.isPremium ? Icons.workspace_premium_rounded : Icons.flash_on_rounded,
                      size: 13,
                      color: _quota!.isPremium ? const Color(0xFFF59E0B) : accentCyan,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      _quota!.isUnlimited ? 'VIP ∞' : '${_quota!.remaining}/${_quota!.limit}',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: _quota!.isPremium ? const Color(0xFFF59E0B) : iconColor,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          // History Button
          IconButton(
            icon: Icon(Icons.history_rounded, color: iconColor),
            onPressed: _showConversationsHistorySheet,
            tooltip: LanguageService().text('Lịch sử trò chuyện', 'Chat history'),
          ),
          // New Chat Button
          IconButton(
            icon: Icon(Icons.add_comment_outlined, color: iconColor),
            onPressed: _startNewConversation,
            tooltip: LanguageService().text('Đoạn chat mới', 'New chat'),
          ),
        ],
      ),
      body: Column(
        children: [
          // Message list / Empty Starter
          Expanded(
            child: _isLoading
                ? const Center(
                    child: CircularProgressIndicator(
                      valueColor: AlwaysStoppedAnimation<Color>(Color(0xFF6C63FF)),
                    ),
                  )
                : _messages.isEmpty
                    ? _buildStarterView()
                    : ListView.builder(
                        controller: _scrollController,
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                        itemCount: _messages.length + (_isSending ? 1 : 0),
                        itemBuilder: (context, index) {
                          if (index == _messages.length && _isSending) {
                            return _buildTypingIndicator();
                          }
                          final msg = _messages[index];
                          return _buildMessageBubble(msg);
                        },
                      ),
          ),

          // Bottom Input Bar
          _buildInputBar(),
        ],
      ),
    );
  }

  Widget _buildStarterView() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textPrimary = isDark ? Colors.white : AppColors.lightTextPrimary;
    final textSecondary = isDark ? Colors.white60 : AppColors.lightTextSecondary;
    final accentCyan = isDark ? const Color(0xFF00E5FF) : const Color(0xFF0891B2);
    final chipBg = isDark ? Colors.white.withOpacity(0.04) : AppColors.lightSurface;
    final chipBorder = isDark ? Colors.white.withOpacity(0.08) : AppColors.lightBorder;

    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      child: Column(
        children: [
          const SizedBox(height: 20),
          Container(
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF7C3AED).withOpacity(isDark ? 0.55 : 0.28),
                  blurRadius: 28,
                  spreadRadius: 3,
                ),
                BoxShadow(
                  color: const Color(0xFF00E5FF).withOpacity(isDark ? 0.35 : 0.2),
                  blurRadius: 16,
                  spreadRadius: 1,
                ),
              ],
            ),
            child: ClipOval(
              child: Image.asset(
                'assets/images/ai_dj_icon.png',
                width: 80,
                height: 80,
                fit: BoxFit.cover,
              ),
            ),
          ),
          const SizedBox(height: 18),
          Text(
            LanguageService().text(
              'Trợ lý âm nhạc MusicFlow AI',
              'MusicFlow AI Music Assistant',
            ),
            style: TextStyle(
              color: textPrimary,
              fontSize: 20,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.3,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            LanguageService().text(
              'Yêu cầu bài hát, tạo playlist theo cảm xúc, tìm hiểu nghệ sĩ hoặc giải thích lời bài hát ngay tức thì.',
              'Request songs, create mood playlists, explore artists, or explain lyrics instantly.',
            ),
            textAlign: TextAlign.center,
            style: TextStyle(color: textSecondary, fontSize: 13, height: 1.4),
          ),
          const SizedBox(height: 24),

          // Quick Suggestion Chips
          Align(
            alignment: Alignment.centerLeft,
            child: Text(
              LanguageService().text(
                'GỢI Ý YÊU CẦU NHANH',
                'QUICK PROMPTS',
              ),
              style: TextStyle(
                color: accentCyan.withOpacity(0.95),
                fontSize: 11,
                fontWeight: FontWeight.w800,
                letterSpacing: 1.0,
              ),
            ),
          ),
          const SizedBox(height: 10),
          ..._quickPrompts.map((prompt) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: InkWell(
                  onTap: () => _sendMessage(prompt),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: chipBg,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: chipBorder),
                      boxShadow: isDark ? null : AppShadows.cardShadow,
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.flash_on_rounded, size: 16, color: accentCyan),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            prompt,
                            style: TextStyle(
                              color: isDark ? Colors.white70 : AppColors.lightTextPrimary,
                              fontSize: 13,
                            ),
                          ),
                        ),
                        Icon(
                          Icons.arrow_forward_ios_rounded,
                          size: 12,
                          color: isDark ? Colors.white30 : Colors.black26,
                        ),
                      ],
                    ),
                  ),
                ),
              )),
        ],
      ),
    );
  }

  Widget _buildMessageBubble(AssistantMessage msg) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isAssistant = msg.isAssistant;
    final externalLinks = msg.metadata['externalLinks'] is List
        ? (msg.metadata['externalLinks'] as List).whereType<Map>().toList()
        : <Map>[];

    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: isAssistant ? CrossAxisAlignment.start : CrossAxisAlignment.end,
        children: [
          Row(
            mainAxisAlignment: isAssistant ? MainAxisAlignment.start : MainAxisAlignment.end,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (isAssistant) ...[
                Container(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: isDark ? Colors.white.withOpacity(0.2) : AppColors.lightBorder,
                      width: 1,
                    ),
                  ),
                  child: ClipOval(
                    child: Image.asset(
                      'assets/images/ai_dj_icon.png',
                      width: 28,
                      height: 28,
                      fit: BoxFit.cover,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
              ],
              Flexible(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  decoration: BoxDecoration(
                    gradient: isAssistant
                        ? null
                        : const LinearGradient(colors: [Color(0xFF6C63FF), Color(0xFF5A4FE0)]),
                    color: isAssistant
                        ? (isDark ? Colors.white.withOpacity(0.06) : AppColors.lightSurface)
                        : null,
                    borderRadius: BorderRadius.circular(18).copyWith(
                      bottomLeft: isAssistant ? const Radius.circular(4) : const Radius.circular(18),
                      bottomRight: !isAssistant ? const Radius.circular(4) : const Radius.circular(18),
                    ),
                    border: isAssistant
                        ? Border.all(
                            color: isDark ? Colors.white.withOpacity(0.1) : AppColors.lightBorder,
                          )
                        : null,
                    boxShadow: (!isDark && isAssistant) ? AppShadows.cardShadow : null,
                  ),
                  child: _buildFormattedMessageText(
                    msg.content,
                    TextStyle(
                      color: isAssistant
                          ? (isDark ? Colors.white : AppColors.lightTextPrimary)
                          : Colors.white,
                      fontSize: 14,
                      height: 1.45,
                    ),
                  ),
                ),
              ),
            ],
          ),

          if (isAssistant && externalLinks.isNotEmpty) ...[
            const SizedBox(height: 8),
            Padding(
              padding: const EdgeInsets.only(left: 36),
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                children: externalLinks.map((link) {
                  final label = link['label']?.toString() ??
                      LanguageService().text('Mở nền tảng', 'Open platform');
                  final url = link['url']?.toString() ?? '';
                  return OutlinedButton.icon(
                    onPressed: () => _openExternalMusicLink(url),
                    icon: const Icon(Icons.open_in_new_rounded, size: 16),
                    label: Text(label),
                  );
                }).toList(),
              ),
            ),
          ],

          // Embedded Songs / Playlist Card if generated
          if (isAssistant && msg.songs.isNotEmpty) ...[
            const SizedBox(height: 10),
            _buildEmbeddedPlaylistCard(msg),
          ],
        ],
      ),
    );
  }

  Future<void> _openExternalMusicLink(String value) async {
    final uri = Uri.tryParse(value);
    if (uri == null ||
        uri.scheme != 'https' ||
        !{
          'music.youtube.com',
          'www.youtube.com',
          'youtube.com',
          'open.spotify.com',
          'music.apple.com',
          'itunes.apple.com',
        }.contains(uri.host)) {
      AppToast.showError(
        context,
        LanguageService().text(
          'Liên kết nền tảng âm nhạc không hợp lệ.',
          'Invalid music platform link.',
        ),
      );
      return;
    }

    final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!opened && mounted) {
      AppToast.showError(
        context,
        LanguageService().text(
          'Không thể mở liên kết nền tảng âm nhạc.',
          'Could not open music platform link.',
        ),
      );
    }
  }

  Widget _buildEmbeddedPlaylistCard(AssistantMessage msg) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final songs = msg.songs;
    final playlistTitle = msg.metadata['playlist']?['title'] ??
        LanguageService().text(
          'Danh sách phát AI DJ đề xuất',
          'AI DJ Recommended Playlist',
        );
    final cardBg = isDark ? const Color(0xFF1E153A) : AppColors.lightSurface;
    final textPrimary = isDark ? Colors.white : AppColors.lightTextPrimary;
    final textSecondary = isDark ? Colors.white54 : AppColors.lightTextSecondary;
    final accentCyan = isDark ? const Color(0xFF00E5FF) : const Color(0xFF0891B2);

    return Container(
      margin: const EdgeInsets.only(left: 30),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: isDark ? AppColors.primary.withOpacity(0.4) : AppColors.primary.withOpacity(0.25),
        ),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withOpacity(isDark ? 0.15 : 0.08),
            blurRadius: 16,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      playlistTitle,
                      style: TextStyle(
                        color: textPrimary,
                        fontWeight: FontWeight.w800,
                        fontSize: 14,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      LanguageService().text(
                        '${songs.length} bài hát gợi ý',
                        '${songs.length} recommended songs',
                      ),
                      style: TextStyle(color: accentCyan, fontSize: 11, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              ElevatedButton.icon(
                onPressed: () => _playAllSongs(songs),
                icon: const Icon(Icons.play_arrow_rounded, size: 16, color: Color(0xFF090D1A)),
                label: Text(
                  LanguageService().text('Phát tất cả', 'Play all'),
                  style: const TextStyle(color: Color(0xFF090D1A), fontWeight: FontWeight.w800, fontSize: 12),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF00E5FF),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Divider(color: isDark ? Colors.white12 : AppColors.lightBorder, height: 1),
          const SizedBox(height: 6),

          // Top 3 preview songs
          ...songs.take(4).map((s) => ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: Image.network(
                    s.imageUrl,
                    width: 36,
                    height: 36,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(
                      width: 36,
                      height: 36,
                      color: isDark ? Colors.grey[800] : Colors.grey[200],
                      child: Icon(Icons.music_note, size: 18, color: textSecondary),
                    ),
                  ),
                ),
                title: Text(
                  s.title,
                  style: TextStyle(color: textPrimary, fontSize: 13, fontWeight: FontWeight.w600),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: Text(
                  s.artists.join(', '),
                  style: TextStyle(color: textSecondary, fontSize: 11),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                trailing: IconButton(
                  icon: const Icon(Icons.play_circle_fill_rounded, color: Color(0xFF6C63FF), size: 28),
                  onPressed: () => _playSong(s),
                ),
                onTap: () => _playSong(s),
              )),
        ],
      ),
    );
  }

  Widget _buildTypingIndicator() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        children: [
          ClipOval(
            child: Image.asset(
              'assets/images/ai_dj_icon.png',
              width: 28,
              height: 28,
              fit: BoxFit.cover,
            ),
          ),
          const SizedBox(width: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: isDark ? Colors.white.withOpacity(0.06) : AppColors.lightSurface,
              borderRadius: BorderRadius.circular(16),
              border: isDark ? null : Border.all(color: AppColors.lightBorder),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 14,
                  height: 14,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: isDark ? const Color(0xFF00E5FF) : AppColors.primary,
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  LanguageService().text(
                    'AI đang suy nghĩ và tìm kiếm nhạc...',
                    'AI is thinking and searching for music...',
                  ),
                  style: TextStyle(
                    color: isDark ? Colors.white60 : AppColors.lightTextSecondary,
                    fontSize: 12,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInputBar() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bottomPadding = MediaQuery.of(context).viewInsets.bottom > 0
        ? 8.0
        : MediaQuery.of(context).padding.bottom + 8.0;

    return Container(
      padding: EdgeInsets.only(
        left: 12,
        right: 12,
        top: 8,
        bottom: bottomPadding,
      ),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF120C22) : AppColors.lightSurface,
        border: Border(
          top: BorderSide(
            color: isDark ? Colors.white.withOpacity(0.08) : AppColors.lightBorder,
          ),
        ),
      ),
      child: Row(
        children: [
          // Voice button
          IconButton(
            icon: Icon(
              Icons.mic_rounded,
              color: isDark ? const Color(0xFF00E5FF) : AppColors.primary,
            ),
            onPressed: _openVoiceInput,
            tooltip: LanguageService().text('Nói với AI', 'Speak to AI'),
          ),

          // Text Field
          Expanded(
            child: RepaintBoundary(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(
                  color: isDark ? Colors.white.withOpacity(0.06) : AppColors.lightBackground,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(
                    color: isDark ? Colors.white.withOpacity(0.1) : AppColors.lightBorder,
                  ),
                ),
                child: TextField(
                  controller: _textController,
                  style: TextStyle(
                    color: isDark ? Colors.white : AppColors.lightTextPrimary,
                    fontSize: 14,
                  ),
                  decoration: InputDecoration(
                    hintText: LanguageService().text(
                      'Hỏi trợ lý AI hoặc yêu cầu nhạc...',
                      'Ask AI assistant or request music...',
                    ),
                    hintStyle: TextStyle(
                      color: isDark ? Colors.white38 : AppColors.lightTextSecondary,
                      fontSize: 13,
                    ),
                    border: InputBorder.none,
                    contentPadding: const EdgeInsets.symmetric(vertical: 10),
                  ),
                  onSubmitted: _sendMessage,
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),

          // Send Button
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(colors: [Color(0xFF6C63FF), Color(0xFF00E5FF)]),
              shape: BoxShape.circle,
            ),
            child: IconButton(
              icon: const Icon(Icons.send_rounded, color: Colors.white, size: 18),
              onPressed: () => _sendMessage(_textController.text),
            ),
          ),
        ],
      ),
    );
  }
}
