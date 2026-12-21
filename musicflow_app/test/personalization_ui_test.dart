import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:musicflow_app/core/audio/global_audio_state.dart';
import 'package:musicflow_app/presentation/screens/settings/settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:musicflow_app/presentation/screens/settings/edit_profile_screen.dart';
import 'package:musicflow_app/presentation/screens/settings/profile_widgets.dart';
import 'package:musicflow_app/presentation/screens/ai_dj/ai_dj_screen.dart';
import 'package:musicflow_app/presentation/widgets/music_ai_chat.dart';

void main() {
  Future<void> show(
    WidgetTester tester,
    Widget child, {
    bool dark = false,
  }) async {
    tester.view.physicalSize = const Size(320, 720);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: dark ? ThemeData.dark() : ThemeData.light(),
        home: MediaQuery(
          data: const MediaQueryData(
            size: Size(320, 720),
            textScaler: TextScaler.linear(1.3),
            disableAnimations: true,
          ),
          child: child,
        ),
      ),
    );
    await tester.pump();
  }

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('Settings controls the playback queue autoplay state', (
    tester,
  ) async {
    final audio = GlobalAudioState();
    final initial = audio.isAutoplayEnabled;
    addTearDown(() => audio.setAutoplayEnabled(initial));
    await show(tester, const SettingsScreen());
    await tester.pump(const Duration(milliseconds: 300));
    final toggle = find.text('Tự động phát');
    await tester.scrollUntilVisible(
      toggle,
      180,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pump();
    await tester.tap(toggle);
    await tester.pump();
    expect(audio.isAutoplayEnabled, !initial);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'AI suggestions send the full request and the composer gates input',
    (tester) async {
      final controller = TextEditingController();
      addTearDown(controller.dispose);
      final messages = <String>[];
      bool busy = false;
      late StateSetter redraw;
      await show(
        tester,
        Scaffold(
          body: StatefulBuilder(
            builder: (_, update) {
              redraw = update;
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Column(
                  children: [
                    Expanded(child: MusicAiStarter(onPrompt: messages.add)),
                    MusicAiComposer(
                      controller: controller,
                      busy: busy,
                      onSend: messages.add,
                      onVoice: () => messages.add('voice'),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
        dark: true,
      );
      await tester.tap(find.text('Tập trung'));
      expect(messages.single, contains('không lời'));
      await tester.tap(find.byTooltip('Nói với AI'));
      await tester.enterText(find.byType(TextField), '   ');
      await tester.pump();
      await tester.tap(find.byTooltip('Gửi'));
      expect(messages.length, 2);
      await tester.enterText(find.byType(TextField), '  Nhạc jazz  ');
      await tester.pump();
      await tester.tap(find.byTooltip('Gửi'));
      expect(messages.last, 'Nhạc jazz');
      redraw(() => busy = true);
      await tester.pump();
      await tester.tap(find.byTooltip('Gửi'));
      await tester.tap(find.byTooltip('Nói với AI'));
      expect(messages.length, 3);
      expect(tester.takeException(), isNull);
    },
  );

  test('Mood playlist keeps feedback and skips hidden tracks in stage labels', () {
    final playlist = MoodPlaylist.fromJson({
      '_id': 'playlist',
      'feedback': 'like',
      'songs': [
        {'_id': 'visible', 'title': 'Song'},
      ],
      'journey': [
        {'label': 'Thư giãn', 'songIds': ['hidden', 'visible']},
        {'label': 'Vui lên', 'songIds': ['deleted']},
      ],
    });
    expect(playlist.feedback, 'like');
    expect(playlist.stageStarts, {'visible': 'Thư giãn'});
    expect(MoodPlaylist.fromJson({}).stageStarts, isEmpty);
  });

  testWidgets('Mood journey suggestion sends the transition', (tester) async {
    final messages = <String>[];
    await show(tester, Scaffold(body: MusicAiStarter(onPrompt: messages.add)));
    final choice = find.text('Từ buồn đến vui');
    await tester.ensureVisible(choice);
    await tester.pumpAndSettle();
    await tester.tap(choice);
    expect(messages.single, 'Tạo playlist từ buồn đến vui');
  });

  testWidgets('AI DJ opens without a session or a layout exception', (
    tester,
  ) async {
    await show(
      tester,
      AiDjScreen(onSongTap: (_) {}, onPlayAll: (_, {startIndex = 0}) {}),
    );
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.textContaining('Yêu cầu đăng nhập'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Profile handles blank name and appearance changes', (
    tester,
  ) async {
    bool edited = false;
    bool night = false;
    await show(
      tester,
      Scaffold(
        body: Column(
          children: [
            ProfileSummary(
              name: ' ',
              email: 'very-long-display-address@example.com',
              avatarUrl: '',
              plan: 'PREMIUM',
              onEdit: () => edited = true,
            ),
            AppearancePicker(dark: night, onChanged: (value) => night = value),
          ],
        ),
      ),
    );
    await tester.tap(find.byTooltip('Chỉnh sửa hồ sơ'));
    await tester.tap(find.text('Tối'));
    expect(edited, isTrue);
    expect(night, isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Editing the name previews changes and keeps email read-only', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      'user_data': jsonEncode({'name': 'An', 'email': 'an@example.com'}),
    });
    await show(tester, const EditProfileScreen());
    await tester.pump(const Duration(milliseconds: 300));
    final fields = find.byType(TextField);
    expect(tester.widget<TextField>(fields.last).readOnly, isTrue);
    expect(
      tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed,
      isNull,
    );
    await tester.enterText(fields.first, 'Minh');
    await tester.pump();
    expect(find.text('Minh'), findsNWidgets(2));
    expect(
      tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed,
      isNotNull,
    );
    await tester.enterText(fields.first, ' ');
    await tester.pump();
    expect(
      tester.widget<ElevatedButton>(find.byType(ElevatedButton)).onPressed,
      isNull,
    );
    expect(tester.takeException(), isNull);
  });
}
