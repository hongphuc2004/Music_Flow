import 'dart:convert';
import 'dart:async';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:musicflow_app/data/services/auth_service.dart';
import 'api_config.dart';

class NetworkException implements Exception {
  final String message;
  final bool timedOut;
  NetworkException(this.message, {this.timedOut = false});

  @override
  String toString() => message;
}

class ApiClient {
  static const Duration defaultTimeout = Duration(seconds: 15);
  static const int maxRetries = 3;

  /// Helper to generate common headers including optional JWT authentication token
  static Future<Map<String, String>> _getHeaders({
    bool requireAuth = true,
    Map<String, String>? extraHeaders,
  }) async {
    final headers = <String, String>{
      'Content-Type': 'application/json',
    };

    if (requireAuth) {
      final token = await AuthService.getToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }

    if (extraHeaders != null) {
      headers.addAll(extraHeaders);
    }
    return headers;
  }

  /// Rebuild the multipart stream only after a rejected token. A timeout
  /// may mean the server already created the resource.
  static Future<http.Response> multipart(
    http.MultipartRequest Function() build,
  ) async {
    final origin = ApiConfig.baseUrl;
    void checkOrigin() {
      if (origin != ApiConfig.baseUrl) {
        throw NetworkException('Máy chủ đã thay đổi. Vui lòng thử lại.');
      }
    }

    Future<http.Response> send() async {
      final headers = await _getHeaders()..remove('Content-Type');
      checkOrigin();
      final request = build()..headers.addAll(headers);
      final response = await request.send().then(http.Response.fromStream)
          .timeout(const Duration(seconds: 60));
      checkOrigin();
      return response;
    }

    final response = await send();
    if (response.statusCode == 401 && await AuthService.tryRefreshToken()) {
      return send();
    }
    return response;
  }

  /// Sends a generalized HTTP request with automatic retries and custom timeout
  static Future<http.Response> request({
    required String method,
    required Uri uri,
    dynamic body,
    bool requireAuth = true,
    Map<String, String>? headers,
    Duration timeout = defaultTimeout,
  }) async {
    int attempts = 0;
    final origin = ApiConfig.baseUrl;
    void checkEnvironment() {
      if (origin != ApiConfig.baseUrl) {
        throw NetworkException('Máy chủ đã thay đổi. Vui lòng thử lại.');
      }
    }
    final allHeaders = await _getHeaders(requireAuth: requireAuth, extraHeaders: headers);
    final String? bodyStr = body is String ? body : (body != null ? jsonEncode(body) : null);

    while (attempts < maxRetries) {
      checkEnvironment();
      try {
        attempts++;
        late http.Response response;
        if (method == 'GET') {
          response = await http.get(uri, headers: allHeaders).timeout(timeout);
        } else if (method == 'POST') {
          response = await http.post(uri, headers: allHeaders, body: bodyStr).timeout(timeout);
        } else if (method == 'PUT') {
          response = await http.put(uri, headers: allHeaders, body: bodyStr).timeout(timeout);
        } else if (method == 'DELETE') {
          response = await http.delete(uri, headers: allHeaders, body: bodyStr).timeout(timeout);
        } else if (method == 'PATCH') {
          response = await http.patch(uri, headers: allHeaders, body: bodyStr).timeout(timeout);
        }
        if (response.statusCode == 401 && requireAuth) {
          checkEnvironment();
          final refreshed = await AuthService.tryRefreshToken();
          if (refreshed) {
            final refreshedHeaders = await _getHeaders(requireAuth: true, extraHeaders: headers);
            checkEnvironment();
            if (method == 'GET') {
              response = await http.get(uri, headers: refreshedHeaders).timeout(timeout);
            } else if (method == 'POST') {
              response = await http.post(uri, headers: refreshedHeaders, body: bodyStr).timeout(timeout);
            } else if (method == 'PUT') {
              response = await http.put(uri, headers: refreshedHeaders, body: bodyStr).timeout(timeout);
            } else if (method == 'DELETE') {
              response = await http.delete(uri, headers: refreshedHeaders, body: bodyStr).timeout(timeout);
            } else if (method == 'PATCH') {
              response = await http.patch(uri, headers: refreshedHeaders, body: bodyStr).timeout(timeout);
            }
          }
        }
        checkEnvironment();
        return response;
      } on NetworkException {
        rethrow;
      } on TimeoutException {
        if (attempts >= maxRetries) {
          throw NetworkException('Kết nối quá chậm. Vui lòng kiểm tra mạng.', timedOut: true);
        }
      } on SocketException {
        if (attempts >= maxRetries) {
          throw NetworkException('Không có kết nối mạng.');
        }
      } catch (e) {
        if (attempts >= maxRetries) {
          throw NetworkException('Lỗi kết nối: $e');
        }
      }

      // Delay before retrying using exponential backoff
      await Future.delayed(Duration(milliseconds: 500 * attempts));
    }

    throw NetworkException('Không thể kết nối sau $maxRetries lần thử.');
  }

  static Future<http.Response> get(
    Uri uri, {
    bool requireAuth = false,
    Map<String, String>? headers,
    Duration timeout = defaultTimeout,
  }) {
    return request(
      method: 'GET',
      uri: uri,
      requireAuth: requireAuth,
      headers: headers,
      timeout: timeout,
    );
  }

  static Future<http.Response> post(
    Uri uri, {
    dynamic body,
    bool requireAuth = true,
    Map<String, String>? headers,
    Duration timeout = defaultTimeout,
  }) {
    return request(
      method: 'POST',
      uri: uri,
      body: body,
      requireAuth: requireAuth,
      headers: headers,
      timeout: timeout,
    );
  }

  static Future<http.Response> put(
    Uri uri, {
    dynamic body,
    bool requireAuth = true,
    Map<String, String>? headers,
    Duration timeout = defaultTimeout,
  }) {
    return request(
      method: 'PUT',
      uri: uri,
      body: body,
      requireAuth: requireAuth,
      headers: headers,
      timeout: timeout,
    );
  }

  static Future<http.Response> delete(
    Uri uri, {
    dynamic body,
    bool requireAuth = true,
    Map<String, String>? headers,
    Duration timeout = defaultTimeout,
  }) {
    return request(
      method: 'DELETE',
      uri: uri,
      body: body,
      requireAuth: requireAuth,
      headers: headers,
      timeout: timeout,
    );
  }

  static Future<http.Response> patch(
    Uri uri, {
    dynamic body,
    bool requireAuth = true,
    Map<String, String>? headers,
    Duration timeout = defaultTimeout,
  }) {
    return request(
      method: 'PATCH',
      uri: uri,
      body: body,
      requireAuth: requireAuth,
      headers: headers,
      timeout: timeout,
    );
  }
}
