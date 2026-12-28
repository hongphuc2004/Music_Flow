import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:musicflow_app/presentation/screens/ai_assistant/ai_assistant_screen.dart';
import 'package:musicflow_app/presentation/widgets/music_ai_chat.dart';

void main() {
  testWidgets(
    'scroll to song 10 inside the AI card and play the whole queue from it',
    (tester) async {
      FlutterSecureStorage.setMockInitialValues({});
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 800);
      addTearDown(tester.view.reset);
      final tracks = List.generate(
        10,
        (i) => {
          '_id': 's$i',
          'title': 'Track ${i + 1}',
          'artists': ['Artist'],
        },
      );
      final client = MockClient((request) async {
        final data = switch (request.url.pathSegments.last) {
          'conversations' => [
            {'_id': 'c'},
          ],
          'c' => {
            'messages': [
              {
                '_id': 'm',
                'role': 'model',
                'content': 'Playlist',
                'metadata': {'songs': tracks},
              },
            ],
          },
          _ => null,
        };
        return http.Response(jsonEncode({'success': true, 'data': data}), 200);
      });
      final starts = <int>[];
      await http.runWithClient(() async {
        await tester.pumpWidget(
          MaterialApp(
            home: AiAssistantScreen(
              onPlayAll: (songs, {startIndex = 0}) {
                expect(songs.length, 10);
                starts.add(startIndex);
              },
            ),
          ),
        );
        await tester.pumpAndSettle();
        final card = find.byType(MusicAiTrackList);
        expect(find.text('Track 1').hitTestable(), findsOneWidget);
        expect(find.text('Track 10').hitTestable(), findsNothing);
        final top = tester.getTopLeft(card);
        await tester.drag(card, const Offset(0, -550));
        await tester.pumpAndSettle();
        expect(tester.getTopLeft(card), top);
        expect(find.text('Track 10').hitTestable(), findsOneWidget);
        await tester.tap(find.text('Track 10'));
        await tester.tap(find.byIcon(Icons.play_arrow_rounded));
        expect(starts, [9, 0]);
      }, () => client);
    },
  );
}
