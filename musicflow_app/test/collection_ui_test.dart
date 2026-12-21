import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:musicflow_app/data/models/artist_profile_model.dart';
import 'package:musicflow_app/data/models/playlist_model.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_header_section.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_screen.dart';
import 'package:musicflow_app/presentation/screens/library/playlist_tile.dart';
import 'package:musicflow_app/presentation/widgets/collection_tile.dart';
import 'package:musicflow_app/presentation/widgets/mini_player_wrapper.dart';

void main() {
  testWidgets('Artist play all keeps the playback controls on the same route', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({});
    final queue = <Song>[];
    await http.runWithClient(
      () async {
        await tester.pumpWidget(
          MaterialApp(
            home: ArtistScreen(
              artistName: 'Test artist',
              onPlayAll: (songs, {startIndex = 0}) => queue.addAll(songs),
            ),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 600));
        final play = find.text('Phát tất cả');
        await tester.ensureVisible(play);
        await tester.tap(play);
        await tester.pump();
        expect(queue.single.title, 'First song');
        final wrapper = find.ancestor(
          of: play,
          matching: find.byType(MiniPlayerWrapper),
        );
        expect(
          tester.widget<MiniPlayerWrapper>(wrapper).showFloatingNavBar,
          isFalse,
        );
      },
      () => MockClient(
        (_) async => http.Response(
          '{"success":true,"artist":{"_id":"1","name":"Test artist",'
          '"songs":[{"_id":"s1","title":"First song"}]}}',
          200,
        ),
      ),
    );
  });

  Future<void> compact(
    WidgetTester tester,
    Widget child, {
    bool dark = false,
  }) async {
    tester.view.physicalSize = const Size(320, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: dark ? ThemeData.dark() : ThemeData.light(),
        home: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(1.3)),
          child: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: child,
            ),
          ),
        ),
      ),
    );
  }

  testWidgets('Collection tiles open the selected category without artwork', (
    tester,
  ) async {
    final taps = <int>[];
    await compact(
      tester,
      Row(
        spacing: 12,
        children: [
          for (final (i, title) in [
            'Nhạc không lời thư giãn',
            'Bài hát đã tải',
          ].indexed)
            Expanded(
              child: SizedBox(
                height: 136,
                child: CollectionTile(
                  title: title,
                  subtitle: i == 1 ? '20 bài hát' : null,
                  color: Colors.indigo,
                  icon: Icons.album,
                  onTap: () => taps.add(i),
                ),
              ),
            ),
        ],
      ),
    );
    await tester.tap(find.text('Bài hát đã tải'));
    await tester.tap(find.text('Nhạc không lời thư giãn'));
    expect(taps, [1, 0]);
    expect(tester.takeException(), isNull);
  });

  for (final grid in [true, false]) {
    testWidgets('Playlist actions stay separate in grid=$grid', (tester) async {
      final playlist = Playlist(
        id: 'mix',
        userId: 'user',
        name: 'Tuyển tập những giai điệu buổi sáng',
        description: 'Danh sách cá nhân',
        songs: [
          Song(
            id: 'song',
            title: 'Morning',
            artists: ['MusicFlow'],
            audioUrl: '',
            imageUrl: '',
            lyrics: '',
          ),
        ],
      );
      final actions = <String>[];
      await compact(
        tester,
        SizedBox(
          width: grid ? 137 : 288,
          height: grid ? 220 : null,
          child: PlaylistTile(
            playlist: playlist,
            grid: grid,
            playing: grid,
            onOpen: () => actions.add('open'),
            onOptions: () => actions.add('options'),
            onPlayPause: () => actions.add('playback'),
          ),
        ),
        dark: grid,
      );
      await tester.tap(find.byTooltip(grid ? 'Tạm dừng' : 'Phát playlist'));
      await tester.tap(find.byTooltip('Tùy chọn'));
      await tester.tap(find.text(playlist.name));
      expect(actions, ['playback', 'options', 'open']);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets(
    'Artist bio expands, collapses and keeps playback actions accessible',
    (tester) async {
      final actions = <String>[];
      await compact(
        tester,
        ArtistHeaderSection(
          artist: ArtistProfile(
            id: 'artist',
            name: 'Nghệ sĩ có tên dài',
            avatarUrl: '',
            coverUrl: '',
            bio: 'Một câu chuyện về âm nhạc. ' * 5,
            totalSongs: 20,
            totalLikes: 90,
            monthlyListeners: 1000,
            followers: 150,
            latestReleaseLabel: '',
          ),
          isFollowing: false,
          isFollowLoading: false,
          onPlayAll: () => actions.add('play'),
          onShuffle: () => actions.add('shuffle'),
          onFollow: () => actions.add('follow'),
        ),
        dark: true,
      );
      await tester.tap(find.text('Quan tâm'));
      await tester.tap(find.text('Đọc thêm'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(find.text('Thu gọn'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      await tester.ensureVisible(find.text('Phát tất cả'));
      await tester.tap(find.text('Phát tất cả'));
      await tester.tap(find.byTooltip('Phát ngẫu nhiên'));
      expect(actions, ['follow', 'play', 'shuffle']);
      expect(tester.takeException(), isNull);
    },
  );
}
