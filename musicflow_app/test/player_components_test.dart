import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:musicflow_app/data/models/lrc_line_model.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/screens/player/player_components.dart';
import 'package:musicflow_app/presentation/widgets/synced_lyrics_view.dart';

void main() {
  testWidgets('Distinct artwork produces distinct player accents', (
    tester,
  ) async {
    Future<Color> sample(Color color) async {
      final recorder = ui.PictureRecorder();
      Canvas(recorder).drawColor(color, BlendMode.src);
      final picture = recorder.endRecording();
      final image = await picture.toImage(32, 32);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      picture.dispose();
      return albumAccent(MemoryImage(Uint8List.sublistView(bytes!)));
    }

    final red = await tester.runAsync(() => sample(Colors.red));
    final green = await tester.runAsync(() => sample(Colors.green));
    expect(red, isNotNull);
    expect(green, isNotNull);
    expect(red, isNot(defaultPlayerAccent));
    expect(green, isNot(defaultPlayerAccent));
    expect(red, isNot(green));
  });

  testWidgets('Missing or invalid artwork keeps the fallback accent', (
    tester,
  ) async {
    expect(await albumAccent(null), defaultPlayerAccent);
    final color = await tester.runAsync(
      () => albumAccent(MemoryImage(Uint8List(3))),
    );
    expect(color, defaultPlayerAccent);
  });

  testWidgets('Compact queue selects one copy of a repeated song', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final controller = ScrollController();
    addTearDown(controller.dispose);
    final song = Song(
      id: '1',
      title: 'Bản nhạc có tựa đề rất dài để kiểm tra hàng chờ',
      artists: ['MusicFlow'],
      audioUrl: '',
      imageUrl: '',
      lyrics: '',
      duration: 185,
    );
    final selected = <int>[];
    var page = 2;
    var toggled = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MediaQuery(
            data: const MediaQueryData(textScaler: TextScaler.linear(1.3)),
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 64),
                  child: PlayerTabs(
                    page: page,
                    hasQueue: true,
                    accent: defaultPlayerAccent,
                    onTap: (i) => page = i,
                  ),
                ),
                Expanded(
                  child: PlayerQueue(
                    songs: [song, song],
                    currentIndex: 1,
                    playing: false,
                    accent: defaultPlayerAccent,
                    autoplay: false,
                    toggleAutoplay: () => toggled = true,
                    onSelect: selected.add,
                    controller: controller,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    expect(find.text('3:05'), findsOneWidget);
    expect(find.byIcon(Icons.pause_rounded), findsOneWidget);
    await tester.tap(find.text(song.title).last);
    await tester.tap(find.text(song.title).first);
    expect(selected, [0]);
    await tester.tap(find.byType(Switch));
    expect(toggled, isTrue);
    await tester.tap(find.byIcon(Icons.lyrics_outlined));
    expect(page, 1);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Lyrics seek only when synchronized and selectable', (
    tester,
  ) async {
    const lines = [
      LrcLine(timestamp: Duration.zero, text: 'Câu đầu'),
      LrcLine(timestamp: Duration(seconds: 4), text: 'Câu sau'),
    ];
    final seeks = <Duration>[];
    Future<void> show(bool synced, bool karaoke) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SyncedLyricsView(
              lyrics: lines,
              currentPosition: const Duration(seconds: 1),
              isSynced: synced,
              isKaraokeMode: karaoke,
              onLineTap: seeks.add,
            ),
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 350));
      await tester.tap(find.text('Câu sau'));
    }

    await show(true, true);
    await show(true, false);
    await show(false, false);
    expect(seeks, [lines.last.timestamp, lines.last.timestamp]);
  });
}
