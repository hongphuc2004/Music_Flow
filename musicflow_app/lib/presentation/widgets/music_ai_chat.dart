import 'package:flutter/material.dart';
import '../../core/services/language_service.dart';
import '../../core/theme/app_theme.dart';

/// Keep each queue independently scrollable inside the conversation.
class MusicAiTrackList extends StatefulWidget {
  const MusicAiTrackList({
    super.key,
    required this.itemCount,
    required this.itemBuilder,
  });

  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;

  @override
  State<MusicAiTrackList> createState() => _MusicAiTrackListState();
}

class _MusicAiTrackListState extends State<MusicAiTrackList> {
  final _controller = ScrollController(keepScrollOffset: false);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(maxHeight: 280),
      child: Material(
        type: MaterialType.transparency,
        child: Scrollbar(
          controller: _controller,
          thumbVisibility: true,
          child: ListView.builder(
            controller: _controller,
            primary: false,
            shrinkWrap: true,
            padding: const EdgeInsets.only(right: 8),
            itemCount: widget.itemCount,
            itemBuilder: widget.itemBuilder,
          ),
        ),
      ),
    );
  }
}

class MusicAiStarter extends StatelessWidget {
  final ValueChanged<String>? onPrompt;
  const MusicAiStarter({super.key, required this.onPrompt});

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    final prompts = [
      (
        Icons.spa_outlined,
        const Color(0xff73ebd2),
        l.text('Thư giãn', 'Unwind'),
        l.text(
          'Gợi ý playlist nhạc chill cuối tuần',
          'Suggest a chill weekend playlist',
        ),
      ),
      (
        Icons.headphones_rounded,
        const Color(0xffbcb2ff),
        l.text('Tập trung', 'Focus'),
        l.text(
          'Nhạc không lời để học và làm việc',
          'Instrumental music for study and work',
        ),
      ),
      (
        Icons.water_drop_outlined,
        const Color(0xff98ceff),
        l.text('Ngày mưa', 'Rainy day'),
        l.text(
          'Nhạc acoustic nhẹ nhàng lúc trời mưa',
          'Gentle acoustic songs for a rainy day',
        ),
      ),
      (
        Icons.bolt_rounded,
        const Color(0xffffbb8c),
        l.text('Năng lượng', 'Energy'),
        l.text(
          'Tạo playlist sôi động để tập gym',
          'Create an upbeat gym playlist',
        ),
      ),
      (
        Icons.trending_up_rounded,
        const Color(0xff98ceff),
        l.text('Từ buồn đến vui', 'Lift my mood'),
        l.text(
          'Tạo playlist từ buồn đến vui',
          'Create a playlist from sad to happy',
        ),
      ),
      (
        Icons.trending_down_rounded,
        const Color(0xff73ebd2),
        l.text('Dịu dần', 'Wind down'),
        l.text(
          'Tạo playlist từ sôi động đến thư giãn',
          'Create a playlist from energetic to calm',
        ),
      ),
    ];
    final motion = !MediaQuery.disableAnimationsOf(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 620),
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1),
            duration: motion
                ? const Duration(milliseconds: 360)
                : Duration.zero,
            curve: Curves.easeOutCubic,
            builder: (_, value, child) => Transform.translate(
              offset: Offset(0, 12 * (1 - value)),
              child: Opacity(opacity: value, child: child),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [
                        Color(0xff30225d),
                        Color(0xff403580),
                        Color(0xff166474),
                      ],
                      begin: Alignment.bottomLeft,
                      end: Alignment.topRight,
                    ),
                    borderRadius: BorderRadius.circular(26),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'MUSICFLOW AI',
                              style: TextStyle(
                                color: Color(0xffa8f7ef),
                                letterSpacing: 1.6,
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              l.text(
                                'Hôm nay bạn muốn nghe gì?',
                                'What would you like to hear?',
                              ),
                              style: const TextStyle(
                                fontSize: 23,
                                height: 1.12,
                                color: Colors.white,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 10),
                      ClipOval(
                        child: Image.asset(
                          'assets/images/ai_dj_icon.png',
                          width: 76,
                          height: 76,
                          fit: BoxFit.cover,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 22),
                Text(
                  l.text('Chọn một gợi ý', 'Try a suggestion'),
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 10),
                LayoutBuilder(
                  builder: (context, bounds) {
                    final columns =
                        bounds.maxWidth < 265 ||
                            MediaQuery.textScalerOf(context).scale(14) > 20
                        ? 1
                        : 2;
                    return Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: [
                        for (final (icon, color, title, prompt) in prompts)
                          SizedBox(
                            width:
                                (bounds.maxWidth - 10 * (columns - 1)) /
                                columns,
                            child: Material(
                              color: Color.alphaBlend(
                                color.withValues(alpha: .15),
                                Theme.of(context).colorScheme.surface,
                              ),
                              borderRadius: BorderRadius.circular(18),
                              clipBehavior: Clip.antiAlias,
                              child: InkWell(
                                onTap: onPrompt == null
                                    ? null
                                    : () => onPrompt!(prompt),
                                child: Padding(
                                  padding: const EdgeInsets.all(13),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Icon(
                                            icon,
                                            color:
                                                Theme.of(context).brightness ==
                                                    Brightness.dark
                                                ? color
                                                : Color.lerp(
                                                    color,
                                                    Colors.black,
                                                    .55,
                                                  ),
                                            size: 23,
                                          ),
                                          const Spacer(),
                                          const Icon(
                                            Icons.north_east_rounded,
                                            size: 16,
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 10),
                                      Text(
                                        title,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w800,
                                          fontSize: 15,
                                        ),
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        prompt,
                                        style: TextStyle(
                                          fontSize: 12,
                                          height: 1.35,
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.onSurfaceVariant,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 8),
                TextButton.icon(
                  icon: const Icon(Icons.person_search_rounded),
                  onPressed: onPrompt == null
                      ? null
                      : () => onPrompt!(
                          l.text(
                            'Tìm những bài hát hay nhất của Khang Việt',
                            'Find the best songs by Khang Viet',
                          ),
                        ),
                  label: Text(
                    l.text(
                      'Khám phá nhạc của Khang Việt',
                      'Explore songs by Khang Viet',
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class MusicAiComposer extends StatelessWidget {
  final TextEditingController controller;
  final bool busy;
  final ValueChanged<String> onSend;
  final VoidCallback onVoice;
  const MusicAiComposer({
    super.key,
    required this.controller,
    required this.busy,
    required this.onSend,
    required this.onVoice,
  });

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    final colors = Theme.of(context).colorScheme;
    void send(String value) {
      if (!busy && value.trim().isNotEmpty) onSend(value.trim());
    }

    return SafeArea(
      top: false,
      minimum: const EdgeInsets.symmetric(vertical: 8),
      child: Material(
        color: colors.surfaceContainerHigh,
        shape: StadiumBorder(side: BorderSide(color: colors.outlineVariant)),
        child: Row(
          children: [
            IconButton(
              tooltip: l.text('Nói với AI', 'Speak to AI'),
              onPressed: busy ? null : onVoice,
              icon: const Icon(Icons.mic_rounded),
            ),
            Expanded(
              child: TextField(
                controller: controller,
                readOnly: busy,
                textInputAction: TextInputAction.send,
                onSubmitted: send,
                decoration: InputDecoration.collapsed(
                  hintText: l.text('Yêu cầu nhạc…', 'Ask for music…'),
                ),
              ),
            ),
            ValueListenableBuilder<TextEditingValue>(
              valueListenable: controller,
              builder: (_, value, _) => IconButton.filled(
                tooltip: l.text('Gửi', 'Send'),
                style: IconButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  foregroundColor: Colors.white,
                ),
                onPressed: busy || value.text.trim().isEmpty
                    ? null
                    : () => send(value.text),
                icon: busy
                    ? const SizedBox.square(
                        dimension: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.arrow_upward_rounded),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
