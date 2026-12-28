import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/services/language_service.dart';
import '../../data/models/playlist_model.dart';
import '../../data/services/assistant_api_service.dart';
import '../../data/services/playlist_api_service.dart';

class PlaylistEditor extends StatefulWidget {
  final Playlist? playlist;
  final Future<List<PlaylistCover>> Function() loadCovers;
  const PlaylistEditor({
    super.key,
    this.playlist,
    this.loadCovers = PlaylistApiService.randomCovers,
  });

  static Future<Playlist?> show(BuildContext context, {Playlist? playlist}) =>
      showDialog<Playlist>(
        context: context,
        barrierDismissible: false,
        builder: (_) => PlaylistEditor(playlist: playlist),
      );

  @override
  State<PlaylistEditor> createState() => _PlaylistEditorState();
}

class _PlaylistEditorState extends State<PlaylistEditor> {
  final _turn = AssistantTurn();
  final _form = GlobalKey<FormState>();
  final _prompt = TextEditingController();
  late final _name = TextEditingController(text: widget.playlist?.name);
  late final _description = TextEditingController(
    text: widget.playlist?.description,
  );
  late bool _public = widget.playlist?.isPublic ?? false;
  List<PlaylistCover> _presets = [];
  PlaylistCover? _cover;
  bool _loading = true, _generating = false, _saving = false, _picking = false;
  String? _error;
  bool get _busy => _saving || _generating || _picking;
  String t(String vi, String en) => LanguageService().text(vi, en);

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  @override
  void dispose() {
    _name.dispose();
    _description.dispose();
    _prompt.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    setState(() => _loading = true);
    try {
      final covers = await widget.loadCovers();
      if (mounted) setState(() => _presets = covers);
    } catch (_) {
      if (mounted) setState(() => _presets = []);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _select(PlaylistCover cover) => setState(() {
    _cover = cover;
    _error = null;
  });

  Future<void> _pick() async {
    setState(() => _picking = true);
    try {
      final file = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        requestFullMetadata: false,
      );
      if (file == null || !mounted) return;
      final cover = await file.length() > PlaylistCover.maxBytes
          ? null
          : PlaylistCover.upload(await file.readAsBytes());
      if (!mounted) return;
      if (cover == null) {
        setState(
          () => _error = t(
            'Hãy chọn ảnh JPEG, PNG hoặc WebP tối đa 5 MB.',
            'Choose a JPEG, PNG or WebP up to 5 MB.',
          ),
        );
      } else {
        _select(cover);
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = t(
            'Không thể mở ảnh đã chọn.',
            'Could not open this image.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _picking = false);
    }
  }

  String _coverFailure(AssistantSendResult result) {
    if (result.errorCode == 'COVER_PROVIDER_LIMIT') {
      return t(
        'Dịch vụ tạo ảnh đang giới hạn lượt sử dụng. MusicFlow chưa trừ lượt AI của bạn. Hãy thử lại sau hoặc chọn ảnh có sẵn.',
        'The image provider has reached a usage limit. No MusicFlow AI credit was used. Try again later or choose an existing image.',
      );
    }
    if (result.errorCode == 'COVER_STORAGE') {
      return t(
        'MusicFlow chưa lưu được ảnh mới. Ảnh bìa cũ vẫn được giữ. Hãy thử lại sau.',
        'MusicFlow couldn’t store the new cover. Your previous cover is unchanged. Please retry later.',
      );
    }
    if (result.errorCode == 'COVER_UNAVAILABLE') {
      return t(
        'Dịch vụ tạo ảnh chưa trả về ảnh hợp lệ. Bạn thử lại sau nhé.',
        'The image provider did not return a valid image. Try again later.',
      );
    }
    if (result.isQuotaExceeded) {
      return t(
        'Bạn đã hết lượt AI hôm nay. Hãy thử lại sau 0 giờ hoặc chọn ảnh có sẵn.',
        'You’ve used today’s AI allowance. Try again after midnight or choose an existing image.',
      );
    }
    if (result.errorCode == 'NETWORK') {
      return t(
        'Không kết nối được với MusicFlow. Hãy kiểm tra mạng rồi thử lại.',
        'Couldn’t reach MusicFlow. Check your connection and try again.',
      );
    }
    if (result.errorCode == 'TIMEOUT' || result.status == 504) {
      return t(
        'Ảnh đang mất nhiều thời gian hơn dự kiến. Hãy kiểm tra lịch sử AI trước khi thử lại.',
        'The cover is taking longer than expected. Check your AI history before retrying.',
      );
    }
    if (result.errorCode == 'COVER_EMPTY' || result.success) {
      return t(
        'Dịch vụ tạo ảnh đã phản hồi nhưng chưa trả về ảnh bìa. Bạn thử lại sau ít phút nhé.',
        'The image service returned no cover. Try again in a few minutes.',
      );
    }
    return switch (result.status) {
      401 => t(
        'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để tạo ảnh bìa.',
        'Your session has expired. Sign in again to create a cover.',
      ),
      403 => t(
        'Tài khoản này chưa được phép tạo ảnh bìa. Bạn có thể chọn ảnh có sẵn.',
        'This account cannot generate covers. Choose an existing image instead.',
      ),
      409 => t(
        'Yêu cầu này đã được gửi. Hãy kiểm tra lịch sử AI trước khi gửi lại.',
        'Your request was already sent. Check your AI history before retrying.',
      ),
      429 => t(
        'Có quá nhiều yêu cầu cùng lúc. Bạn đợi một chút rồi thử lại nhé.',
        'Too many requests at once. Wait a moment and try again.',
      ),
      _ => t(
        'MusicFlow đang gặp sự cố khi tạo ảnh bìa. Bạn có thể thử lại sau hoặc chọn ảnh có sẵn.',
        'MusicFlow couldn’t create the cover. Try again later or choose an existing image.',
      ),
    };
  }

  Future<void> _generate() async {
    if (_busy || _prompt.text.trim().isEmpty) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _generating = true;
      _error = null;
    });
    final prompt = 'Tạo ảnh bìa playlist ${_prompt.text.trim()}';
    try {
      final result = await AssistantApiService.sendMessage(
        prompt: prompt,
        requestId: _turn.begin(prompt, null),
      );
      if (!mounted) return;
      if (!result.success) {
        setState(() => _error = _coverFailure(result));
        return;
      }
      final action = result.clientActions
          .whereType<Map>()
          .where((a) => a['type'] == 'SHOW_IMAGE')
          .firstOrNull;
      final url =
          result.assistantMessage?.metadata['imageUrl'] ??
          action?['payload']?['imageUrl'];
      if (url is String && url.isNotEmpty) {
        var failed = false;
        await precacheImage(
          NetworkImage(url),
          context,
          onError: (_, _) => failed = true,
        );
        if (!mounted) return;
        if (failed) {
          setState(
            () => _error = t(
              'Không tải được ảnh từ dịch vụ tạo ảnh. Ảnh bìa cũ vẫn được giữ. Hãy thử lại.',
              'The generated image could not be loaded. Your previous cover is unchanged. Please try again.',
            ),
          );
          return;
        }
        _turn.reset();
        _select(PlaylistCover(url: url));
      } else {
        _turn.reset();
        final decision = result.assistantMessage?.metadata['domainDecision'];
        setState(
          () => _error = decision == 'clarify' || decision == 'outside'
              ? t(
                  'Mình chưa hiểu ảnh bìa bạn muốn. Hãy mô tả chủ thể và màu sắc, ví dụ “đĩa than trên nền tím”.',
                  'Describe the subject and colors, for example “a vinyl record on a purple background”.',
                )
              : _coverFailure(result),
        );
      }
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  Future<void> _save() async {
    if (_busy || !_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _saving = true;
      _error = null;
    });
    final result = await PlaylistApiService.savePlaylist(
      playlistId: widget.playlist?.id,
      name: _name.text,
      description: _description.text,
      isPublic: _public,
      cover: _cover,
    );
    if (!mounted) return;
    if (result.success && result.playlist != null) {
      Navigator.pop(context, result.playlist);
      return;
    }
    setState(() {
      _saving = false;
      _error =
          result.message ??
          t(
            'Không lưu được playlist. Vui lòng thử lại.',
            'Could not save the playlist. Please retry.',
          );
    });
  }

  Widget _preview(String url) {
    final bytes = _cover?.bytes;
    const placeholder = Center(
      child: Icon(Icons.music_note_rounded, size: 42, color: Colors.grey),
    );
    Widget fallback(BuildContext context, Object error, StackTrace? stack) =>
        const Center(child: Icon(Icons.broken_image_outlined));
    return ColoredBox(
      color: Colors.grey.withValues(alpha: .12),
      child: bytes != null
          ? Image.memory(bytes, fit: BoxFit.cover, errorBuilder: fallback)
          : url.isEmpty
          ? placeholder
          : Image.network(url, fit: BoxFit.cover, errorBuilder: fallback),
    );
  }

  @override
  Widget build(BuildContext context) {
    final edit = widget.playlist != null;
    final theme = Theme.of(context);
    final accent = theme.brightness == Brightness.dark
        ? const Color(0xffb6a5ff)
        : const Color(0xff5942cd);
    final url = _cover?.url ?? widget.playlist?.coverImage ?? '';
    final hasCover = url.isNotEmpty || _cover?.bytes != null;
    final cancel = _busy ? null : () => Navigator.pop(context);
    const gap = SizedBox(height: 14);
    const progress = SizedBox.square(
      dimension: 18,
      child: CircularProgressIndicator(strokeWidth: 2),
    );
    InputDecoration field(String label) => InputDecoration(
      labelText: label,
      isDense: true,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
    );
    return PopScope(
      canPop: !_busy,
      child: Dialog(
        insetPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
        backgroundColor: theme.brightness == Brightness.dark
            ? const Color(0xff1b192c)
            : theme.colorScheme.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 440),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(18, 12, 18, 16),
            child: Form(
              key: _form,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          edit
                              ? t('Chỉnh sửa playlist', 'Edit playlist')
                              : t('Tạo playlist mới', 'New playlist'),
                          style: theme.textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      IconButton(
                        onPressed: cancel,
                        icon: const Icon(Icons.close),
                        tooltip: MaterialLocalizations.of(
                          context,
                        ).closeButtonTooltip,
                      ),
                    ],
                  ),
                  Center(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(18),
                      child: InkWell(
                        onTap: hasCover
                            ? () => showDialog<void>(
                                context: context,
                                builder: (ctx) => Dialog(
                                  child: Stack(
                                    children: [
                                      AspectRatio(
                                        aspectRatio: 1,
                                        child: _preview(url),
                                      ),
                                      Positioned(
                                        right: 4,
                                        top: 4,
                                        child: IconButton.filledTonal(
                                          onPressed: () => Navigator.pop(ctx),
                                          icon: const Icon(Icons.close),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              )
                            : null,
                        child: SizedBox.square(
                          dimension: 114,
                          child: _preview(url),
                        ),
                      ),
                    ),
                  ),
                  Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      TextButton.icon(
                        onPressed: _busy ? null : _pick,
                        icon: const Icon(Icons.cloud_upload_outlined),
                        label: Text(t('Tải ảnh lên', 'Upload image')),
                      ),
                      if (hasCover)
                        IconButton(
                          onPressed: _busy
                              ? null
                              : () => _select(const PlaylistCover()),
                          tooltip: t('Xóa ảnh bìa', 'Remove cover'),
                          icon: const Icon(Icons.delete_outline),
                        ),
                    ],
                  ),
                  Text(
                    t(
                      'JPEG, PNG, WebP · Tối đa 5 MB',
                      'JPEG, PNG, WebP · Up to 5 MB',
                    ),
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodySmall,
                  ),
                  gap,
                  TextFormField(
                    controller: _name,
                    enabled: !_saving,
                    decoration: field(t('Tên playlist *', 'Playlist name *')),
                    textInputAction: TextInputAction.next,
                    validator: (v) => (v ?? '').trim().isEmpty
                        ? t('Nhập tên playlist', 'Enter a playlist name')
                        : null,
                  ),
                  gap,
                  TextField(
                    controller: _description,
                    enabled: !_saving,
                    decoration: field(t('Mô tả', 'Description')),
                    minLines: 2,
                    maxLines: 4,
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          t('Ảnh bìa gợi ý', 'Suggested covers'),
                          style: theme.textTheme.titleSmall,
                        ),
                      ),
                      IconButton(
                        onPressed: _loading || _busy ? null : _refresh,
                        icon: const Icon(Icons.refresh_rounded),
                        tooltip: t('Đổi mẫu', 'Refresh covers'),
                      ),
                    ],
                  ),
                  if (_loading)
                    const LinearProgressIndicator()
                  else if (_presets.isEmpty)
                    Text(
                      t(
                        'Chưa có ảnh gợi ý. Nhấn làm mới để thử lại.',
                        'No covers available. Tap refresh to retry.',
                      ),
                    )
                  else
                    Row(
                      children: [
                        for (final preset in _presets)
                          Expanded(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 2,
                              ),
                              child: AspectRatio(
                                aspectRatio: 1,
                                child: InkWell(
                                  onTap: _busy ? null : () => _select(preset),
                                  child: ClipRRect(
                                    borderRadius: BorderRadius.circular(10),
                                    child: Stack(
                                      fit: StackFit.expand,
                                      children: [
                                        Image.network(
                                          preset.thumbnail,
                                          fit: BoxFit.cover,
                                          semanticLabel:
                                              preset.metadata['photographer'],
                                          errorBuilder: (_, _, _) => const Icon(
                                            Icons.broken_image_outlined,
                                          ),
                                        ),
                                        if (url == preset.url)
                                          ColoredBox(
                                            color: Colors.black45,
                                            child: Icon(
                                              Icons.check_circle,
                                              color: Colors.white,
                                            ),
                                          ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  if ((_cover?.metadata['photographer'] ?? '').isNotEmpty)
                    Text(
                      '© ${_cover!.metadata['photographer']} · Unsplash',
                      style: theme.textTheme.bodySmall,
                    ),
                  gap,
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: accent.withValues(alpha: .08),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: accent.withValues(alpha: .4)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Icon(Icons.auto_awesome, color: accent, size: 18),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                t(
                                  'Tạo ảnh bìa bằng AI',
                                  'Generate an AI cover',
                                ),
                                style: theme.textTheme.titleSmall,
                              ),
                            ),
                          ],
                        ),
                        gap,
                        TextField(
                          controller: _prompt,
                          enabled: !_busy,
                          decoration: field(
                            t('VD: Bầu trời đêm', 'Try a night sky'),
                          ),
                          maxLines: 2,
                          minLines: 1,
                        ),
                        const SizedBox(height: 6),
                        ValueListenableBuilder(
                          valueListenable: _prompt,
                          builder: (_, value, _) => FilledButton.tonalIcon(
                            onPressed: _busy || value.text.trim().isEmpty
                                ? null
                                : _generate,
                            icon: _generating
                                ? progress
                                : const Icon(Icons.auto_awesome, size: 18),
                            label: Text(
                              _generating
                                  ? t('Đang tạo…', 'Generating…')
                                  : t('Tạo với AI', 'Generate with AI'),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  SwitchListTile.adaptive(
                    contentPadding: EdgeInsets.zero,
                    value: _public,
                    onChanged: _saving
                        ? null
                        : (v) => setState(() => _public = v),
                    title: Text(
                      _public
                          ? t('Công khai', 'Public')
                          : t('Riêng tư', 'Private'),
                    ),
                    subtitle: Text(
                      _public
                          ? t('Mọi người có thể xem', 'Anyone can view')
                          : t('Chỉ mình bạn truy cập', 'Only you can access'),
                    ),
                  ),
                  if (_error != null)
                    Text(
                      _error!,
                      style: TextStyle(color: theme.colorScheme.error),
                    ),
                  gap,
                  Wrap(
                    alignment: WrapAlignment.end,
                    spacing: 10,
                    children: [
                      TextButton(
                        onPressed: cancel,
                        child: Text(t('Hủy', 'Cancel')),
                      ),
                      FilledButton(
                        onPressed: _busy ? null : _save,
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xff6555ea),
                          foregroundColor: Colors.white,
                        ),
                        child: _saving
                            ? progress
                            : Text(
                                edit
                                    ? t('Lưu lại', 'Save')
                                    : t('Tạo playlist', 'Create playlist'),
                              ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
