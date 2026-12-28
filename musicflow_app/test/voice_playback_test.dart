import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:musicflow_app/core/services/tts_service.dart';
import 'package:musicflow_app/core/services/voice_assistant_service.dart';
import 'package:musicflow_app/data/services/assistant_api_service.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/widgets/voice_ai_dj_sheet.dart';
import 'package:speech_to_text/speech_to_text.dart';

class _Voice extends Fake implements VoiceAssistantService {
  int starts = 0;

  @override
  Future<bool> startListening({
    required Function(String) onResult,
    required Function(String) onComplete,
    Function(String)? onError,
    Function(String)? onStatus,
    String localeId = 'vi_VN',
    Duration pauseFor = const Duration(seconds: 2),
    Duration listenFor = const Duration(seconds: 30),
    ListenMode listenMode = ListenMode.dictation,
  }) async {
    starts++;
    onComplete('Tìm nhạc');
    return true;
  }

  @override
  Future<void> cancelListening() async {}
}

class _Speech extends Fake implements TtsService {
  @override
  VoidCallback? onCompletion;
  @override
  Function(String)? onError;
  bool speaking = false;
  @override
  Future<bool> initialize() async => true;
  @override
  Future<void> speak(String text) async {
    speaking = true;
  }

  @override
  Future<void> stop() async {
    if (speaking) onCompletion?.call();
    speaking = false;
  }
}

void main() {
  final tracks = List.generate(
    14,
    (i) => {'_id': 's$i', 'audioUrl': 'audio$i'},
  );
  test('a specific song starts at its own index in the voice queue', () {
    final result = AssistantSendResult(
      success: true,
      message: 'OK',
      songs: [Song.fromJson(tracks[3])],
      clientActions: [
        {
          'type': 'PLAY_SONG',
          'payload': {'songId': 's3', 'songs': tracks},
        },
      ],
    );
    expect(result.voiceQueue.startIndex, 3);
    expect(result.voiceQueue.songs, hasLength(14));
  });

  for (final scenario in [
    'skip',
    'finish',
    'empty',
    'dismiss',
    'speak again',
  ]) {
    testWidgets('voice search results - $scenario', (tester) async {
      FlutterSecureStorage.setMockInitialValues({});
      final voice = _Voice();
      final speech = _Speech();
      var plays = 0;
      final client = MockClient(
        (request) async => http.Response(
          jsonEncode({
            'success': true,
            'data': {
              'conversation': {'_id': 'c'},
              'assistantMessage': 'Results',
              'songs': scenario == 'empty' ? [] : tracks,
              'clientActions': [
                {'type': 'SHOW_SEARCH_RESULTS'},
              ],
            },
          }),
          200,
        ),
      );
      await http.runWithClient(() async {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  onPressed: () => showModalBottomSheet<void>(
                    context: context,
                    isScrollControlled: true,
                    builder: (_) => VoiceAiDjSheet(
                      voiceService: voice,
                      ttsService: speech,
                      onPlayAll: (songs, {startIndex = 0}) {
                        plays++;
                        expect(songs, hasLength(14));
                        expect(startIndex, 0);
                      },
                    ),
                  ),
                  child: const Text('Open'),
                ),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Open'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        await tester.tap(find.byIcon(Icons.send));
        await tester.pump();
        await tester.pump();
        expect(speech.speaking, isTrue);
        final completed = speech.onCompletion!;
        switch (scenario) {
          case 'skip':
            await tester.tap(find.byIcon(Icons.fast_forward_rounded));
          case 'dismiss':
            await tester.tap(find.byIcon(Icons.close));
          case 'speak again':
            await tester.tap(find.byIcon(Icons.mic));
          default:
            completed();
        }
        completed();
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        await tester.pump();
        final rearmed = scenario == 'empty' || scenario == 'speak again';
        expect(plays, scenario == 'skip' || scenario == 'finish' ? 1 : 0);
        expect(voice.starts, rearmed ? 2 : 1);
        expect(
          find.byType(VoiceAiDjSheet),
          rearmed ? findsOneWidget : findsNothing,
        );
        expect(find.text('Open'), findsOneWidget);
      }, () => client);
    });
  }
}
