import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/data/models/topic_model.dart';
import 'package:musicflow_app/data/services/music_preferences.dart';
import 'package:musicflow_app/presentation/screens/onboarding/onboarding_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  final pop = Topic(id: 'p', name: 'Pop', description: '', avatar: '');
  Song track(String id, String artist, String genre) => Song(
    id: id,
    title: 'Track $id',
    artists: [artist],
    audioUrl: '',
    imageUrl: '',
    lyrics: '',
    topicIds: [genre],
  );
  final a = track('a', 'Rose', 'Pop');
  final b = track('b', 'Cloud', 'p');
  final c = track('c', 'Rose', 'Jazz');
  final d = track('d', 'Cloud', 'Jazz');
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('Match both first, then artist, then genre and preserve discovery', () {
    const prefs = MusicPreferences(artists: {'rose'}, topics: {'p'});
    expect(prefs.recommend([d, b], [a, b, c, d], [pop]), [a, c, b, d]);
    expect(const MusicPreferences().recommend([d], [a], [pop]), [d]);
  });
  Future<void> tap(WidgetTester tester, String label) async {
    await tester.ensureVisible(find.text(label));
    await tester.tap(find.text(label));
    await tester.pumpAndSettle();
  }

  Widget intro({bool offline = false}) => MaterialApp(
    home: OnboardingScreen(
      next: const Scaffold(body: Text('Login')),
      loadTopics: () async => offline ? throw Exception() : [pop],
      loadSongs: () async => offline ? [] : [b, a, c, d],
    ),
  );

  testWidgets(
    'First launch on compact screen, back, preview and account binding',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(320, 568));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      expect(await MusicPreferences.shouldIntroduce(), isTrue);
      await tester.pumpWidget(intro());
      await tap(tester, 'Bắt đầu');
      await tap(tester, 'Pop');
      await tap(tester, 'Tiếp tục (1)');
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(
        tester.widget<FilterChip>(find.byType(FilterChip)).selected,
        isTrue,
      );
      await tap(tester, 'Pop');
      await tap(tester, 'Tiếp tục');
      await tap(tester, 'Rose');
      await tap(tester, 'Tiếp tục (1)');
      expect(find.text('Gặp gỡ AI DJ'), findsOneWidget);
      await tap(tester, 'Tiếp tục');
      expect(find.text('Track a'), findsOneWidget);
      expect(find.text('Track b'), findsNothing);
      await tap(tester, 'Vào MusicFlow');
      expect(find.text('Login'), findsOneWidget);
      expect(await MusicPreferences.shouldIntroduce(), isFalse);
      expect((await MusicPreferences.forUser('one')).artists, {'rose'});
      expect((await MusicPreferences.forUser('two')).artists, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Offline retry and skip never block login', (tester) async {
    await tester.pumpWidget(intro(offline: true));
    await tap(tester, 'Bắt đầu');
    await tap(tester, 'Thử lại');
    await tap(tester, 'Tiếp tục');
    await tap(tester, 'Bỏ qua');
    expect(find.text('Login'), findsOneWidget);
    expect(await MusicPreferences.shouldIntroduce(), isFalse);
    expect((await MusicPreferences.forUser('one')).topics, isEmpty);
  });
}
