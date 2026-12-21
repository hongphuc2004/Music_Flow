import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:musicflow_app/presentation/screens/library/playlists_screen.dart';

void main() {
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
        await tester.enterText(find.byType(TextField), 'Weekend');
        await tester.tap(find.text('Tạo playlist'));
        tester.view.resetViewInsets();
        await tester.pumpAndSettle();
        expect(created, isTrue);
        expect(find.text('Weekend'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
      () => MockClient((request) async {
        const item = '{"_id":"1","name":"Weekend"}';
        if (request.method == 'POST') {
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
