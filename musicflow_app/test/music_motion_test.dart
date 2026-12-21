import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:musicflow_app/data/models/playlist_model.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/screens/home/home_new_releases_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_playlist_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_top_section.dart';
import 'package:musicflow_app/presentation/widgets/music_motion.dart';

void main() {
  testWidgets('Home sections enter in order without replaying on rebuild', (
    tester,
  ) async {
    Future<void> show(String text) => tester.pumpWidget(
      MaterialApp(
        home: Column(
          children: [
            const HomeEntrance(order: 0, child: Text('Header')),
            HomeEntrance(order: 3, child: Text(text)),
          ],
        ),
      ),
    );
    await show('Mix');
    await tester.pump(const Duration(milliseconds: 100));
    final opacity = find.descendant(
      of: find.byType(HomeEntrance),
      matching: find.byType(Opacity),
    );
    expect(tester.widget<Opacity>(opacity.first).opacity, greaterThan(0));
    expect(tester.widget<Opacity>(opacity.last).opacity, 0);
    await tester.pumpAndSettle();
    await show('Updated mix');
    expect(tester.widget<Opacity>(opacity.last).opacity, 1);
  });

  testWidgets('Loading placeholder releases its ticker when content arrives', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: SingleChildScrollView(child: MusicSkeleton(home: true)),
      ),
    );
    await tester.pump(const Duration(milliseconds: 300));
    expect(tester.hasRunningAnimations, isTrue);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
    expect(tester.hasRunningAnimations, isFalse);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Same playlist in two shelves opens from the tapped cover and returns',
    (tester) async {
      final item = Playlist(id: 'mix', name: 'Weekend', userId: 'user');
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) {
              void open(CoverSource source) {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => Scaffold(
                      body: Center(
                        child: CoverTransition(
                          source: source,
                          id: item.id,
                          child: const SizedBox.square(
                            dimension: 200,
                            child: Icon(Icons.album),
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              }

              return Scaffold(
                body: Column(
                  children: [
                    HomePlaylistCarousel(
                      playlists: [item],
                      onPlaylistTap: (_) => open(CoverSource.featured),
                    ),
                    HomeNewReleasesSection(
                      playlists: [item],
                      onPlaylistTap: (_) => open(CoverSource.releases),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      );
      final cards = find.byType(PressScale);
      expect(cards, findsNWidgets(2));
      final tags = tester
          .widgetList<Hero>(find.byType(Hero))
          .map((hero) => hero.tag)
          .toSet();
      expect(tags.length, 2);
      final finger = await tester.startGesture(tester.getCenter(cards.last));
      await tester.pump(const Duration(milliseconds: 100));
      expect(
        tester.widget<AnimatedScale>(find.byType(AnimatedScale).last).scale,
        lessThan(1),
      );
      await finger.up();
      await tester.pumpAndSettle();
      expect(tester.widget<Hero>(find.byType(Hero)).tag, (
        CoverSource.releases,
        item.id,
      ));
      Navigator.pop(tester.element(find.byIcon(Icons.album)));
      await tester.pumpAndSettle();
      expect(cards, findsNWidgets(2));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Reduced motion leaves a compact static placeholder and no cover flight',
    (tester) async {
      tester.view.physicalSize = const Size(320, 480);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        const MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(disableAnimations: true),
            child: Scaffold(
              body: SingleChildScrollView(
                child: Column(
                  children: [
                    MusicSkeleton(home: true),
                    HomeEntrance(
                      order: 3,
                      child: PressScale(
                        child: CoverTransition(
                          source: CoverSource.library,
                          id: 'song',
                          child: Text('Mix'),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(AnimatedScale), findsNothing);
      expect(find.byType(Hero), findsNothing);
      expect(tester.hasRunningAnimations, isFalse);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Home carousel waits while the tab is hidden then resumes', (
    tester,
  ) async {
    final tracks = [
      for (final title in ['A', 'B'])
        Song(
          id: title,
          title: title,
          artists: ['MusicFlow'],
          audioUrl: '',
          imageUrl: '',
          lyrics: '',
        ),
    ];
    Future<void> show(bool visible) => tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: TickerMode(
            enabled: visible,
            child: HomeHeroCarousel(
              recommendedSongs: tracks,
              onPlaySong: (_) {},
              onPlayRecommended: () {},
            ),
          ),
        ),
      ),
    );
    await show(false);
    final controller = tester
        .widget<PageView>(find.byType(PageView))
        .controller!;
    await tester.pump(const Duration(seconds: 6));
    expect(controller.page, 0);
    await show(true);
    await tester.pump(const Duration(seconds: 5));
    await tester.pump(const Duration(milliseconds: 700));
    expect(controller.page, 1);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('Track transition retires the previous content once', (
    tester,
  ) async {
    Future<void> show(String title) => tester.pumpWidget(
      MaterialApp(
        home: TrackChange(track: title, child: Text(title)),
      ),
    );
    await show('One');
    await show('Two');
    expect(find.text('One'), findsOneWidget);
    expect(find.text('Two'), findsOneWidget);
    await tester.pumpAndSettle();
    expect(find.text('One'), findsNothing);
    await show('Two');
    expect(tester.hasRunningAnimations, isFalse);
  });
}
