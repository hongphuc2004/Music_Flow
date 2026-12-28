import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:musicflow_app/data/models/playlist_model.dart';
import 'package:musicflow_app/data/services/playlist_api_service.dart';
import 'package:musicflow_app/presentation/widgets/playlist_editor.dart';

void main() {
  http.MultipartRequest request() =>
      http.MultipartRequest('PUT', Uri(path: '/playlists/test'));

  test('cover uploads match the backend file field, MIME types and limit', () {
    for (final entry in {
      'jpeg': [255, 216, 255],
      'png': [137, 80, 78, 71, 13, 10, 26, 10],
      'webp': [82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80],
    }.entries) {
      final bytes = Uint8List(32)..setAll(0, entry.value);
      final data = request();
      PlaylistCover.upload(bytes)!.attach(data);
      expect(data.files.single.field, 'coverImageFile');
      expect(data.files.single.contentType.toString(), 'image/${entry.key}');
      expect(data.fields['coverSource'], 'upload');
    }
    expect(PlaylistCover.upload(Uint8List(32)), isNull);
    expect(
      PlaylistCover.upload(
        Uint8List(PlaylistCover.maxBytes + 1)..setAll(0, [255, 216, 255]),
      ),
      isNull,
    );
  });

  test('preset carries attribution, generated and cleared covers reset it', () {
    final preset = request();
    PlaylistCover.preset({
      'coverUrl': 'preset',
      'photographer': 'Alice',
      'id': 'photo',
    }).attach(preset);
    expect(preset.fields['coverSource'], 'unsplash');
    expect(preset.fields['photoId'], 'photo');
    expect(preset.fields['photographer'], 'Alice');
    for (final url in ['generated', '']) {
      final data = request();
      PlaylistCover(url: url).attach(data);
      expect(data.fields, {'coverSource': '', 'coverImage': url});
    }
  });

  testWidgets(
    'small screens can edit, refresh, change visibility and validate without saving',
    (tester) async {
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      var loads = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: PlaylistEditor(
              playlist: Playlist(
                id: 'playlist',
                userId: 'user',
                name: 'Từ buồn đến vui',
                description: 'Nhạc Việt',
              ),
              loadCovers: () async {
                loads++;
                return [];
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Từ buồn đến vui'), findsOneWidget);
      expect(find.text('Nhạc Việt'), findsOneWidget);
      await tester.enterText(find.byType(TextFormField), '   ');
      await tester.ensureVisible(find.byIcon(Icons.refresh_rounded));
      await tester.tap(find.byIcon(Icons.refresh_rounded));
      await tester.pumpAndSettle();
      expect(loads, 2);
      await tester.ensureVisible(find.text('Lưu lại'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Riêng tư'));
      await tester.pumpAndSettle();
      expect(find.text('Công khai'), findsOneWidget);
      await tester.tap(find.text('Lưu lại'));
      await tester.pumpAndSettle();
      expect(find.text('Nhập tên playlist'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
