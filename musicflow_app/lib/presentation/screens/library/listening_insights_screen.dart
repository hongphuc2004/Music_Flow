import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../../core/services/language_service.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/services/listening_stats_service.dart';
import '../../../data/services/topic_api_service.dart';
import '../../widgets/mini_player_wrapper.dart';

final _text = LanguageService().text;
const _gradient = LinearGradient(
  begin: Alignment.topLeft,
  end: Alignment.bottomRight,
  colors: [Color(0xff5045bf), Color(0xff29255f), Color(0xff114964)],
);

String _time(int ms) {
  final d = Duration(milliseconds: ms);
  if (d.inMinutes == 0) return '${d.inSeconds}${_text(" giây", "s")}';
  final minutes = '${d.inMinutes % 60}${_text(" phút", "m")}';
  return d.inHours == 0
      ? minutes
      : '${d.inHours}${_text(" giờ", "h")} $minutes';
}

class InsightsLink extends StatelessWidget {
  const InsightsLink({super.key});

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 16),
    child: Material(
      borderRadius: BorderRadius.circular(22),
      clipBehavior: Clip.antiAlias,
      child: Ink(
        decoration: const BoxDecoration(gradient: _gradient),
        child: ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 18,
            vertical: 6,
          ),
          leading: const Icon(
            Icons.graphic_eq_rounded,
            size: 32,
            color: Color(0xff78f2ee),
          ),
          title: const Text(
            'MusicFlow Insights',
            style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800),
          ),
          subtitle: Text(
            _text(
              'Thời gian nghe và top yêu thích',
              'Listening time and top picks',
            ),
            style: const TextStyle(color: Colors.white70),
          ),
          trailing: const Icon(Icons.chevron_right, color: Colors.white),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const ListeningInsightsScreen()),
          ),
        ),
      ),
    ),
  );
}

class ListeningInsightsScreen extends StatefulWidget {
  const ListeningInsightsScreen({super.key});
  @override
  State<ListeningInsightsScreen> createState() =>
      _ListeningInsightsScreenState();
}

class _ListeningInsightsScreenState extends State<ListeningInsightsScreen> {
  final stats = ListeningStatsService.instance;
  List<Map>? rows;
  Map<String, String> names = {};
  String? owner;
  bool failed = false;
  int request = 0;

  @override
  void initState() {
    super.initState();
    stats.addListener(_reload);
    _reload(flush: true);
  }

  @override
  void dispose() {
    stats.removeListener(_reload);
    super.dispose();
  }

  Future<void> _reload({bool flush = false}) async {
    final id = ++request;
    if (owner != stats.user) {
      owner = stats.user;
      setState(() => rows = null);
    }
    try {
      final result = await stats.read(flush: flush);
      if (!mounted || id != request) return;
      setState(() {
        rows = result;
        failed = false;
      });
      if (result.isNotEmpty && !_requestedTopics) {
        _requestedTopics = true;
        _loadTopics();
      }
    } catch (_) {
      if (mounted && id == request) setState(() => failed = true);
    }
  }

  bool _requestedTopics = false;
  Future<void> _loadTopics() async {
    try {
      final topics = await TopicApiService.fetchTopics();
      if (mounted) {
        setState(() => names = {for (final t in topics) t.id: t.name});
      }
    } catch (_) {
      // Songs with embedded topic names can still be ranked offline.
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('MusicFlow Insights')),
    body: MiniPlayerWrapper(
      child: failed
          ? Center(
              child: TextButton(
                onPressed: () => _reload(flush: true),
                child: Text(_text('Tải lại thống kê', 'Retry loading stats')),
              ),
            )
          : rows == null
          ? const Center(child: CircularProgressIndicator())
          : InsightsDashboard(rows: rows!, names: names, now: DateTime.now()),
    ),
  );
}

class InsightsDashboard extends StatefulWidget {
  final List<Map> rows;
  final Map<String, String> names;
  final DateTime now;
  const InsightsDashboard({
    super.key,
    required this.rows,
    required this.names,
    required this.now,
  });
  @override
  State<InsightsDashboard> createState() => _InsightsDashboardState();
}

class _InsightsDashboardState extends State<InsightsDashboard> {
  ListeningPeriod period = ListeningPeriod.week;
  @override
  Widget build(BuildContext context) {
    final report = ListeningReport(
      widget.rows,
      widget.now,
      period,
      widget.names,
    );
    final labels = [
      _text('7 ngày qua', 'Last 7 days'),
      _text('Tháng này', 'This month'),
      _text('Tháng trước', 'Last month'),
    ];
    final active = report.days.values.where((v) => v > 0).length;
    final count = report.songs.length;
    final peak = report.days.values.reduce(math.max);
    final date = report.days.entries
        .firstWhere((e) => e.value == peak)
        .key
        .split('-');
    final best = '${date[2]}/${date[1]}';
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        Wrap(
          spacing: 6,
          children: [
            for (final p in ListeningPeriod.values)
              ChoiceChip(
                showCheckmark: false,
                label: Text(labels[p.index]),
                selected: p == period,
                onSelected: (_) => setState(() => period = p),
              ),
          ],
        ),
        const SizedBox(height: 14),
        Container(
          decoration: BoxDecoration(
            gradient: _gradient,
            borderRadius: BorderRadius.circular(26),
          ),
          padding: const EdgeInsets.all(20),
          child: DefaultTextStyle(
            style: const TextStyle(color: Colors.white, fontSize: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_text('Thời gian nghe', 'Listening time')),
                const SizedBox(height: 4),
                Text(
                  _time(report.total),
                  style: const TextStyle(
                    fontSize: 34,
                    fontWeight: FontWeight.w900,
                    letterSpacing: -1,
                  ),
                ),
                Text(
                  _text(
                    '$count bài hát  ·  $active ngày nghe',
                    '$count tracks  ·  $active active days',
                  ),
                ),
                const SizedBox(height: 24),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    for (final e in report.days.entries)
                      Expanded(
                        child: Tooltip(
                          message: '${e.key} · ${_time(e.value)}',
                          child: Padding(
                            padding: EdgeInsets.symmetric(
                              horizontal: report.days.length > 7 ? 1 : 4,
                            ),
                            child: AnimatedContainer(
                              duration: MediaQuery.disableAnimationsOf(context)
                                  ? Duration.zero
                                  : const Duration(milliseconds: 350),
                              curve: Curves.easeOut,
                              height: peak == 0 ? 4 : 4 + 92 * e.value / peak,
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(8),
                                color: e.value == 0
                                    ? Colors.white24
                                    : e.value == peak
                                    ? const Color(0xff75f7ed)
                                    : const Color(0xffadaaff),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    for (final (i, key) in report.days.keys.indexed)
                      if (report.days.length <= 7 ||
                          i == 0 ||
                          i == report.days.length - 1)
                        Flexible(
                          child: Text(
                            key.substring(8),
                            style: const TextStyle(
                              fontSize: 12,
                              color: Colors.white70,
                            ),
                          ),
                        ),
                  ],
                ),
                if (peak > 0) ...[
                  const Divider(height: 28, color: Colors.white24),
                  Text(
                    _text(
                      'Nghe nhiều nhất ngày $best · ${_time(peak)}',
                      'Peak day $best · ${_time(peak)}',
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        if (report.total == 0)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 12),
            child: Text(
              report.lifetime == 0
                  ? _text(
                      'Bật một bài nhạc để bắt đầu thống kê.',
                      'Play a song to start your stats.',
                    )
                  : _text(
                      'Chưa có lượt nghe trong khoảng này.',
                      'No listening activity in this period.',
                    ),
              textAlign: TextAlign.center,
            ),
          ),
        _ranking(
          context,
          _text('Bài hát nghe nhiều', 'Top tracks'),
          report.songs,
          report.titles,
          AppColors.primary,
        ),
        _ranking(
          context,
          _text('Nghệ sĩ nghe nhiều', 'Top artists'),
          report.artists,
          {},
          AppColors.secondary,
        ),
        _ranking(
          context,
          _text('Chủ đề yêu thích', 'Top topics'),
          report.topics,
          {},
          AppColors.accentPink,
        ),
        const Divider(height: 32),
        Text(
          _text(
            'Tổng thời gian nghe · ${_time(report.lifetime)}',
            'All time · ${_time(report.lifetime)}',
          ),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 6),
        Text(
          _text(
            'Chỉ tính thời gian phát nhạc của tài khoản này trên thiết bị này từ khi có Insights.',
            'Only playback on this device for this account since Insights was added is included.',
          ),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }

  Widget _ranking(
    BuildContext context,
    String title,
    Map<String, int> scores,
    Map<String, String> labels,
    Color color,
  ) {
    if (scores.isEmpty) return const SizedBox.shrink();
    final items = scores.entries.toList()
      ..sort((a, b) => b.value.compareTo(a.value));
    return Padding(
      padding: const EdgeInsets.only(top: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: Theme.of(
              context,
            ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
          ),
          for (final (index, item) in items.take(5).indexed)
            Padding(
              padding: const EdgeInsets.only(top: 16),
              child: Row(
                children: [
                  SizedBox(
                    width: 32,
                    child: Text(
                      '0${index + 1}',
                      style: TextStyle(
                        color: color,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                labels[item.key] ?? item.key,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              _time(item.value),
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                        const SizedBox(height: 7),
                        LinearProgressIndicator(
                          value: item.value / items.first.value,
                          color: color,
                          backgroundColor: color.withValues(alpha: .13),
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
