import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/data/services/listening_stats_service.dart';
import 'package:musicflow_app/presentation/screens/library/listening_insights_screen.dart';

Song song(String id) => Song(
  id: id,
  title: id,
  artists: ['A'],
  audioUrl: '',
  imageUrl: '',
  lyrics: '',
);
Map row(String date, int ms) => {
  'date': date,
  'id': '1',
  'title': 'One',
  'artists': ['A', 'A', 'B'],
  'topics': ['pop', 'Pop'],
  'ms': ms,
};

void main() {
  test('Only active time counts across pause, seek, switch and sign out', () {
    int tick = 0;
    final saved = <String>[];
    final clock = ListeningClock(
      (user, s, day, ms) => saved.add('$user-${s.id}-$ms'),
      elapsed: () => tick,
    );
    final a = song('a');
    clock.update('me', a, true);
    tick = 500;
    clock.update('me', a, false);
    tick = 60000;
    clock.update('me', a, true);
    clock.update('me', a, true);
    tick += 700;
    clock.update('me', song('b'), true);
    tick += 250;
    clock.update(null, null, false);
    tick += 3000;
    clock.flush();
    expect(saved, ['me-a-500', 'me-a-700', 'me-b-250']);
  });

  test('Split playback at local midnight across years', () {
    var tick = 0;
    final days = <String, int>{};
    final clock = ListeningClock(
      (u, s, d, ms) => days[dayKey(d)] = ms,
      elapsed: () => tick,
    );
    clock.update('me', song('1'), true);
    tick = 5000;
    clock.flush(now: DateTime(2026, 1, 1, 0, 0, 2));
    expect(days, {'2025-12-31': 3000, '2026-01-01': 2000});
  });

  final rows = [
    row('2025-12-25', 4000),
    row('2025-12-31', 60000),
    row('2026-01-02', 120000),
  ];
  final now = DateTime(2026, 1, 2);
  test(
    'Rolling week and monthly recap deduplicate credits and mapped topics',
    () {
      ListeningReport report(ListeningPeriod p) =>
          ListeningReport(rows, now, p, {'pop': 'Pop'});
      final week = report(ListeningPeriod.week);
      expect(week.days.length, 7);
      expect(week.songs, {'1': 180000});
      expect(week.artists, {'A': 180000, 'B': 180000});
      expect(week.topics, {'Pop': 180000});
      expect(week.lifetime, 184000);
      expect(report(ListeningPeriod.month).total, 120000);
      expect(report(ListeningPeriod.previous).total, 64000);
    },
  );

  testWidgets('Narrow screen switches periods and shows empty state', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(320, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    Widget view(List<Map> data) => MaterialApp(
      home: Scaffold(
        body: InsightsDashboard(rows: data, names: const {}, now: now),
      ),
    );
    await tester.pumpWidget(view(rows));
    expect(find.text('3 phút'), findsWidgets);
    await tester.tap(find.text('Tháng trước'));
    await tester.pumpAndSettle();
    expect(find.text('1 phút'), findsWidgets);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(view([]));
    await tester.pumpAndSettle();
    expect(find.textContaining('Bật một bài'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
