import 'package:flutter/material.dart';
import 'intro_artwork.dart';
import '../../../core/services/language_service.dart';
import '../../../data/models/song_model.dart';
import '../../../data/models/topic_model.dart';
import '../../../data/services/music_preferences.dart';
import '../../../data/services/song_api_service.dart';
import '../../../data/services/topic_api_service.dart';

const _mint = Color(0xff73f6e4);
const _purple = Color(0xff6555ec);
final _t = LanguageService().text;

class OnboardingScreen extends StatefulWidget {
  final Widget next;
  final String? owner;
  final Future<List<Topic>> Function() loadTopics;
  final Future<List<Song>> Function() loadSongs;
  const OnboardingScreen({
    super.key,
    required this.next,
    this.owner,
    this.loadTopics = TopicApiService.fetchTopics,
    this.loadSongs = SongApiService.fetchSongs,
  });
  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  int step = 0;
  bool saving = false;
  final genres = <String>{};
  final artists = <String>{};
  List<Topic>? topics;
  List<Song>? songs;
  MusicPreferences get picks =>
      MusicPreferences(topics: genres, artists: artists);
  Duration get motion =>
      Duration(milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 420);

  @override
  void initState() {
    super.initState();
    _load(widget.loadTopics, (value) => topics = value);
    _load(widget.loadSongs, (value) => songs = value);
  }

  Future<void> _load<T>(
    Future<List<T>> Function() fetch,
    ValueChanged<List<T>?> assign,
  ) async {
    setState(() => assign(null));
    List<T> result;
    try {
      result = await fetch().timeout(const Duration(seconds: 12));
    } catch (_) {
      result = <T>[];
    }
    if (mounted) setState(() => assign(result));
  }

  Future<void> _finish({bool skip = false}) async {
    if (saving) return;
    setState(() => saving = true);
    final saved = await (skip ? const MusicPreferences() : picks).finish(
      owner: widget.owner,
    );
    if (!mounted) return;
    if (!saved) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _t(
              'Chưa lưu được sở thích trên máy.',
              'Could not save preferences.',
            ),
          ),
        ),
      );
    }
    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        transitionDuration: motion,
        pageBuilder: (_, __, ___) => widget.next,
        transitionsBuilder: (_, a, __, child) =>
            FadeTransition(opacity: a, child: child),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final titles = [
      'MusicFlow',
      _t('Bạn thích thể loại nào?', 'What do you listen to?'),
      _t('Nghệ sĩ bạn yêu thích', 'Your favorite artists'),
      _t('Gặp gỡ AI DJ', 'Meet AI DJ'),
      _t('Âm nhạc dành cho bạn', 'Music picked for you'),
    ];
    final captions = [
      _t(
        'Chọn thể loại và nghệ sĩ bạn thích để khám phá những bài hát hợp gu.',
        'Choose a few genres and artists to shape your first mix.',
      ),
      _t(
        'Chọn một hoặc nhiều thể loại yêu thích.',
        'Choose as many genres as you like.',
      ),
      _t(
        'Chạm để ưu tiên nhạc của họ trên Trang chủ.',
        'Tap to hear more of their music on Home.',
      ),
      _t(
        'Nói hoặc nhập cảm xúc của bạn. AI DJ sẽ chọn nhạc hợp tâm trạng.',
        'Tell AI DJ how you feel by voice or text and get a playlist for the moment.',
      ),
      _t(
        'Khám phá thêm các đề xuất trên Trang chủ.',
        'Discover more recommendations on Home.',
      ),
    ];
    final count = step == 1
        ? genres.length
        : step == 2
        ? artists.length
        : 0;
    return PopScope(
      canPop: step == 0 && !saving,
      onPopInvokedWithResult: (popped, _) {
        if (!popped && step > 0 && !saving) setState(() => step--);
      },
      child: Theme(
        data: ThemeData.dark(useMaterial3: true),
        child: Scaffold(
          backgroundColor: const Color(0xff0c0b16),
          body: SafeArea(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 540),
                child: Column(
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(14, 4, 14, 0),
                      child: Row(
                        children: [
                          if (step == 0)
                            const Padding(
                              padding: EdgeInsets.symmetric(horizontal: 10),
                              child: Icon(
                                Icons.graphic_eq_rounded,
                                color: _mint,
                                size: 28,
                              ),
                            )
                          else
                            BackButton(
                              onPressed: saving
                                  ? null
                                  : () => setState(() => step--),
                            ),
                          Expanded(
                            child: Center(
                              child: Semantics(
                                label: _t(
                                  'Bước ${step + 1} trên 5',
                                  'Step ${step + 1} of 5',
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    for (int i = 0; i < 5; i++)
                                      AnimatedContainer(
                                        duration: motion,
                                        width: i == step ? 24 : 6,
                                        height: 6,
                                        margin: const EdgeInsets.symmetric(
                                          horizontal: 3,
                                        ),
                                        decoration: BoxDecoration(
                                          color: i == step
                                              ? _mint
                                              : Colors.white24,
                                          borderRadius: BorderRadius.circular(
                                            4,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          if (step < 4)
                            TextButton(
                              onPressed: saving
                                  ? null
                                  : () => _finish(skip: true),
                              child: Text(
                                _t('Bỏ qua', 'Skip'),
                                style: const TextStyle(color: Colors.white70),
                              ),
                            )
                          else
                            const SizedBox(width: 48),
                        ],
                      ),
                    ),
                    Expanded(
                      child: LayoutBuilder(
                        builder: (_, box) {
                          final hero = step == 0 || step == 3;
                          return AnimatedSwitcher(
                            duration: motion,
                            switchInCurve: Curves.easeOutCubic,
                            transitionBuilder: (child, a) => FadeTransition(
                              opacity: a,
                              child: SlideTransition(
                                position: Tween(
                                  begin: const Offset(.08, 0),
                                  end: Offset.zero,
                                ).animate(a),
                                child: child,
                              ),
                            ),
                            child: SingleChildScrollView(
                              key: ValueKey(step),
                              child: ConstrainedBox(
                                constraints: BoxConstraints(
                                  minHeight: box.maxHeight,
                                ),
                                child: Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  mainAxisAlignment: hero
                                      ? MainAxisAlignment.spaceBetween
                                      : MainAxisAlignment.start,
                                  children: [
                                    if (hero)
                                      SizedBox(
                                        height:
                                            (box.maxHeight -
                                                    (step == 0 ? 230 : 258))
                                                .clamp(174.0, 490.0),
                                        child: IntroArtwork(
                                          ai: step == 3,
                                          motion: motion,
                                          covers: {
                                            for (final s in songs ?? <Song>[])
                                              if (s.imageUrl.isNotEmpty)
                                                s.imageUrl,
                                          }.take(9).toList(),
                                        ),
                                      ),
                                    Padding(
                                      padding: EdgeInsets.fromLTRB(
                                        26,
                                        hero ? 12 : 36,
                                        26,
                                        24,
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          if (step == 0)
                                            Text(
                                              _t('Chào mừng đến', 'Welcome to'),
                                              style: const TextStyle(
                                                color: Colors.white70,
                                                fontSize: 21,
                                                fontWeight: FontWeight.w400,
                                              ),
                                            ),
                                          Text(
                                            titles[step],
                                            style: TextStyle(
                                              fontSize: step == 0 ? 48 : 34,
                                              height: 1.15,
                                              fontWeight: FontWeight.w700,
                                              letterSpacing: -1.2,
                                            ),
                                          ),
                                          const SizedBox(height: 14),
                                          Text(
                                            captions[step],
                                            style: const TextStyle(
                                              fontSize: 16,
                                              height: 1.48,
                                              color: Color(0xffbdbbce),
                                            ),
                                          ),
                                          if (!hero || step == 3)
                                            const SizedBox(height: 22),
                                          if (step == 1 || step == 2)
                                            _options(),
                                          if (step == 3)
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                    horizontal: 15,
                                                    vertical: 14,
                                                  ),
                                              decoration: BoxDecoration(
                                                color: const Color(0xff1a192a),
                                                borderRadius:
                                                    BorderRadius.circular(20),
                                              ),
                                              child: Row(
                                                children: [
                                                  const Icon(
                                                    Icons.mic_none_rounded,
                                                    color: _mint,
                                                  ),
                                                  const SizedBox(width: 12),
                                                  Expanded(
                                                    child: Text(
                                                      _t(
                                                        '“Bật lo-fi để mình tập trung nhé”',
                                                        '“Play lo-fi to help me focus”',
                                                      ),
                                                      style: const TextStyle(
                                                        fontSize: 15,
                                                        height: 1.4,
                                                      ),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                          if (step == 4) ..._preview(),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
                      child: SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: _purple,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(
                              horizontal: 18,
                              vertical: 17,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(18),
                            ),
                          ),
                          onPressed: saving
                              ? null
                              : () {
                                  if (step == 4) {
                                    _finish();
                                  } else {
                                    setState(() => step++);
                                  }
                                },
                          iconAlignment: IconAlignment.end,
                          icon: Icon(
                            step == 4
                                ? Icons.play_arrow_rounded
                                : Icons.arrow_forward_rounded,
                            size: 20,
                          ),
                          label: Text(
                            step == 4
                                ? _t('Vào MusicFlow', 'Open MusicFlow')
                                : step == 0
                                ? _t('Bắt đầu', 'Get started')
                                : '${_t("Tiếp tục", "Continue")}${count > 0 ? " ($count)" : ""}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w600,
                              fontSize: 16,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _options() {
    final genre = step == 1;
    if (genre ? topics == null : songs == null) {
      return const Center(child: CircularProgressIndicator(color: _mint));
    }
    final choices = <String, String>{};
    if (genre) {
      for (final t in topics!) {
        if (t.id.isNotEmpty && t.name.isNotEmpty) choices[t.id] = t.name;
      }
    } else {
      final ranked = MusicPreferences(
        topics: genres,
      ).recommend([], songs!, topics ?? []);
      for (final s in ranked.followedBy(songs!)) {
        for (final name in s.artists) {
          if (name.trim().isNotEmpty) {
            choices[name.trim().toLowerCase()] = name.trim();
          }
        }
      }
    }
    if (choices.isEmpty) {
      return Column(
        children: [
          Text(
            _t(
              'Chưa có dữ liệu. Bạn vẫn có thể tiếp tục.',
              'Nothing loaded yet. You can continue.',
            ),
            textAlign: TextAlign.center,
          ),
          TextButton(
            onPressed: () {
              if (genre) {
                _load(widget.loadTopics, (v) => topics = v);
              } else {
                _load(widget.loadSongs, (v) => songs = v);
              }
            },
            child: Text(_t('Thử lại', 'Retry')),
          ),
        ],
      );
    }
    final selected = genre ? genres : artists;
    return Wrap(
      alignment: WrapAlignment.start,
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final e in choices.entries)
          FilterChip(
            avatar: genre ? null : _avatar(e.key),
            label: Text(e.value, maxLines: 1, overflow: TextOverflow.ellipsis),
            selected: selected.contains(e.key),
            selectedColor: _purple,
            checkmarkColor: Colors.white,
            labelStyle: const TextStyle(
              color: Colors.white,
              fontWeight: FontWeight.w600,
            ),
            backgroundColor: Colors.white10,
            side: BorderSide(
              color: selected.contains(e.key) ? _mint : Colors.white24,
            ),
            shape: const StadiumBorder(),
            padding: const EdgeInsets.all(9),
            onSelected: (checked) => setState(() {
              if (checked) {
                selected.add(e.key);
              } else {
                selected.remove(e.key);
              }
            }),
          ),
      ],
    );
  }

  Widget _avatar(String key) {
    final url = Song.artistAvatars[key];
    const fallback = Icon(Icons.person_rounded, color: _mint);
    if (url == null || url.isEmpty) return fallback;
    return ClipOval(
      child: Image.network(
        url,
        width: 28,
        height: 28,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => fallback,
      ),
    );
  }

  List<Widget> _preview() {
    final matches = picks.recommend([], songs ?? [], topics ?? []).take(3);
    return [
      if (matches.isEmpty)
        _tile(
          Icons.explore_rounded,
          _t(
            'Khám phá các bài hát nổi bật trên MusicFlow.',
            'Discover trending tracks on MusicFlow.',
          ),
        ),
      for (final s in matches)
        _tile(
          Icons.music_note_rounded,
          s.title,
          subtitle: s.artists.join(', '),
        ),
    ];
  }

  Widget _tile(IconData icon, String title, {String? subtitle}) => Container(
    margin: const EdgeInsets.only(bottom: 10),
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: Colors.white10,
      borderRadius: BorderRadius.circular(20),
    ),
    child: Row(
      children: [
        Icon(icon, color: _mint),
        const SizedBox(width: 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                ),
              ),
              if (subtitle != null)
                Text(subtitle, style: const TextStyle(color: Colors.white70)),
            ],
          ),
        ),
      ],
    ),
  );
}
