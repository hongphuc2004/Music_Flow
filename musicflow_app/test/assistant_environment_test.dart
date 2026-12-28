import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:musicflow_app/core/config/api_config.dart';
import 'package:musicflow_app/data/services/assistant_api_service.dart';
import 'package:musicflow_app/data/services/auth_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'Android debug uses USB for history and voice without production credentials',
    () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      const channel = MethodChannel('musicflow/usb');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (call) async {
        expect(call.method, 'watch');
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      FlutterSecureStorage.setMockInitialValues({
        'auth_token': 'production',
        'refresh_token': 'production-refresh',
      });
      final requests = <http.Request>[];
      final client = MockClient((request) async {
        requests.add(request);
        if (request.method == 'GET') {
          return http.Response(
            '{"success":true,"data":[{"_id":"c","scope":"mood"}]}',
            200,
          );
        }
        return http.Response(
          '{"success":true,"data":{"conversation":{"_id":"c"},"assistantMessage":"OK"}}',
          200,
        );
      });

      await http.runWithClient(() async {
        await ApiConfig.init();
        expect(ApiConfig.isProduction, isFalse);
        expect(await AuthService.getToken(), isNull);
        expect(await AuthService.getRefreshToken(), isNull);
        final conversations = await AssistantApiService.getConversations();
        final turn = AssistantTurn();
        final id = turn.begin('test', conversations.single.id);
        final reply = await AssistantApiService.sendMessage(
          prompt: 'test',
          conversationId: conversations.single.id,
          scope: conversations.single.scope,
          requestId: id,
          voice: true,
        );
        expect(reply.success, isTrue);
        expect(requests, hasLength(2));
        expect(requests.every((r) => r.url.host == '127.0.0.1'), isTrue);
        expect(requests.first.url.queryParameters['scope'], 'all');
        expect(jsonDecode(requests.last.body), {
          'scope': 'mood',
          'conversationId': 'c',
          'mode': 'voice',
          'prompt': 'test',
          'requestId': turn.begin('test', 'c'),
        });
      }, () => client);

      final changes = <bool>[];
      ApiConfig.onEnvironmentChanged = () =>
          changes.add(ApiConfig.isProduction);
      addTearDown(() => ApiConfig.onEnvironmentChanged = null);
      Future<void> usb(bool connected) async {
        await messenger.handlePlatformMessage(
          channel.name,
          channel.codec.encodeMethodCall(MethodCall('changed', connected)),
          (_) {},
        );
      }

      await usb(false);
      await usb(true);
      await Future<void>.delayed(const Duration(milliseconds: 900));
      expect(changes, isEmpty);
      await usb(false);
      await Future<void>.delayed(const Duration(milliseconds: 900));
      expect(ApiConfig.isProduction, isTrue);
      expect(await AuthService.getToken(), 'production');
      await usb(true);
      await Future<void>.delayed(const Duration(milliseconds: 900));
      expect(await AuthService.getToken(), isNull);
      expect(changes, [true, false]);
    },
  );
}
