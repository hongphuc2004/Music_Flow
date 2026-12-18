import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/screens/home/home_top_section.dart';
import 'package:musicflow_app/presentation/widgets/mini_player.dart';
import 'package:musicflow_app/presentation/widgets/music_flow_floating_nav_bar.dart';
import 'package:musicflow_app/presentation/widgets/rive/rive_play_pause_button.dart';

void main() {
  for (final brightness in Brightness.values) {
    testWidgets('Music controls on compact screens in $brightness', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(320, 720);
      addTearDown(tester.view.reset);
      final song = Song(
        id: '1',
        title: 'Những giai điệu dành cho một buổi chiều mưa',
        artists: ['MusicFlow Studio', 'Artist'],
        audioUrl: '',
        imageUrl: '',
        lyrics: '',
        isPremium: true,
      );
      final actions = <String>[];
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(brightness: brightness),
          home: MediaQuery(
            data: const MediaQueryData(textScaler: TextScaler.linear(1.3)),
            child: Scaffold(
              body: Column(
                children: [
                  HomeMoodFilter(
                    selectedMood: '🎯 Tất cả',
                    onMoodChanged: actions.add,
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: HomeHeroCarousel(
                      recommendedSongs: [song],
                      onPlaySong: (s) => actions.add(s.id),
                      onPlayRecommended: () => actions.add('all'),
                    ),
                  ),
                  const Spacer(),
                  MiniPlayer(
                    song: song,
                    songTitle: song.title,
                    artist: song.artists.join(', '),
                    isPlaying: false,
                    progress: .4,
                    onPlayPause: () => actions.add('play'),
                    onNext: () => actions.add('next'),
                    onPrevious: () => actions.add('previous'),
                  ),
                  MusicFlowFloatingNavBar(
                    currentIndex: 0,
                    onTap: (i) => actions.add('tab$i'),
                    items: [
                      for (final label in [
                        'Trang chủ',
                        'BXH',
                        'Tìm kiếm',
                        'Trợ lý AI',
                        'Thư viện',
                      ])
                        FloatingNavBarItem(
                          icon: Icons.home,
                          activeIcon: Icons.home,
                          label: label,
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Thư giãn'));
      await tester.tap(find.text('Phát'));
      await tester.tap(find.byIcon(Icons.playlist_play_rounded));
      await tester.tap(find.byType(RivePlayPauseButton));
      await tester.tap(find.byTooltip('Bài sau'));
      await tester.tap(find.byTooltip('Bài trước'));
      await tester.tap(find.text('Tìm kiếm'));
      expect(actions, [
        '🌿 Thư giãn',
        '1',
        'all',
        'play',
        'next',
        'previous',
        'tab2',
      ]);
      expect(
        tester
            .widget<LinearProgressIndicator>(
              find.byType(LinearProgressIndicator),
            )
            .value,
        .4,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
}
