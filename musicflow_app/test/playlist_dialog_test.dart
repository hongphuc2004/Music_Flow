import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:musicflow_app/presentation/screens/library/playlists_screen.dart';
import 'package:musicflow_app/data/models/playlist_model.dart';
import 'package:musicflow_app/presentation/widgets/playlist_editor.dart';

void main() {
  testWidgets('AI cover is generated once and saved on explicit update', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({'auth_token': 'test'});
    var generated = 0;
    var saved = 0;
    final image = await tester.runAsync(() => createTestImage(width: 4, height: 4));
    imageCache.putIfAbsent(
      const NetworkImage('https://example.test/cover.png'),
      () => OneFrameImageStreamCompleter(Future.value(ImageInfo(image: image!))),
    );
    addTearDown(imageCache.clear);
    await http.runWithClient(
      () async {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  onPressed: () => PlaylistEditor.show(
                    context,
                    playlist: Playlist(id: '1', name: 'Weekend', userId: 'u'),
                  ),
                  child: const Text('Edit'),
                ),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Edit'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.byType(TextField).last);
        await tester.enterText(find.byType(TextField).last, 'night sky');
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Tạo với AI'));
        await tester.tap(find.text('Tạo với AI'));
        await tester.pumpAndSettle();
        expect(generated, 1);
        expect(saved, 0);
        await tester.ensureVisible(find.text('Lưu lại'));
        await tester.tap(find.text('Lưu lại'));
        await tester.pumpAndSettle();
        expect(saved, 1);
        expect(find.byType(PlaylistEditor), findsNothing);
      },
      () => MockClient((request) async {
        if (request.method == 'GET') return http.Response('{"covers":[]}', 200);
        if (request.method == 'POST') {
          final body = jsonDecode(utf8.decode(request.bodyBytes));
          expect(body['prompt'], 'Tạo ảnh bìa playlist night sky');
          expect(body['requestId'], isNotEmpty);
          generated++;
          return http.Response(
            '{"success":true,"data":{"metadata":{"imageUrl":"https://example.test/cover.png"}}}',
            200,
          );
        }
        expect(request.method, 'PUT');
        expect(request.url.path, endsWith('/1'));
        expect(request.body, contains('https://example.test/cover.png'));
        saved++;
        return http.Response(
          '{"success":true,"playlist":{"_id":"1","name":"Weekend"}}',
          200,
        );
      }),
    );
  });

  testWidgets(
    'cover errors explain quota and busy responses without exposing raw errors',
    (tester) async {
      FlutterSecureStorage.setMockInitialValues({'auth_token': 'test'});
      var status = 403;
      await http.runWithClient(
        () async {
          await tester.pumpWidget(
            MaterialApp(
              home: Scaffold(body: PlaylistEditor(loadCovers: () async => [])),
            ),
          );
          await tester.pumpAndSettle();
          await tester.enterText(
            find.byType(TextField).last,
            'đĩa than màu tím',
          );
          await tester.pumpAndSettle();
          for (final entry in {
            403: 'hết lượt AI',
            429: 'quá nhiều yêu cầu',
            503: 'gặp sự cố',
          }.entries) {
            status = entry.key;
            await tester.ensureVisible(find.text('Tạo với AI'));
            await tester.tap(find.text('Tạo với AI'));
            await tester.pumpAndSettle();
            expect(find.textContaining(entry.value), findsOneWidget);
            expect(find.textContaining('internal error'), findsNothing);
          }
        },
        () => MockClient(
          (request) async => http.Response(
            jsonEncode({
              'code': status == 403 ? 'AI_QUOTA_EXCEEDED' : 'OTHER',
              'message': 'internal error',
            }),
            status,
          ),
        ),
      );
    },
  );

  testWidgets('Creating the first playlist fits above the keyboard', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({'auth_token': 'test'});
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(411, 720);
    addTearDown(tester.view.reset);
    var created = false;
    await http.runWithClient(
      () async {
        await tester.pumpWidget(const MaterialApp(home: PlaylistsScreen()));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Tạo playlist đầu tiên'));
        await tester.pumpAndSettle();
        tester.view.viewInsets = const FakeViewPadding(bottom: 360);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        final name = find.byType(TextFormField);
        await tester.ensureVisible(name);
        await tester.enterText(name, 'Weekend');
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Tạo playlist'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Tạo playlist'));
        tester.view.resetViewInsets();
        await tester.pumpAndSettle();
        expect(created, isTrue);
        expect(find.text('Weekend'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
      () => MockClient((request) async {
        const item = '{"_id":"1","name":"Weekend"}';
        if (request.url.path.endsWith('/random-covers')) {
          return http.Response('{"success":true,"covers":[]}', 200);
        }
        if (request.method == 'POST') {
          expect(
            request.headers['content-type'],
            startsWith('multipart/form-data'),
          );
          expect(request.body, contains('Weekend'));
          created = true;
          return http.Response('{"success":true,"playlist":$item}', 201);
        }
        return http.Response(
          '{"success":true,"playlists":${created ? '[$item]' : '[]'}}',
          200,
        );
      }),
    );
  });
}
