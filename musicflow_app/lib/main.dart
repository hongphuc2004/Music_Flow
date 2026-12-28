import 'dart:async';

import 'package:flutter/material.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/data/services/auth_service.dart';
import 'package:musicflow_app/presentation/widgets/mini_player.dart';
import 'package:musicflow_app/presentation/screens/splash/splash_screen.dart';
import 'package:musicflow_app/presentation/screens/home/home_screen.dart';
import 'package:musicflow_app/presentation/screens/chart/flowchart_screen.dart';
import 'package:musicflow_app/presentation/screens/search/search_screen.dart';
import 'package:musicflow_app/presentation/screens/ai_assistant/ai_assistant_screen.dart';
import 'package:musicflow_app/presentation/screens/library/library_screen.dart';
import 'package:musicflow_app/core/audio/audio_player_service.dart';
import 'package:musicflow_app/core/audio/global_audio_state.dart';
import 'package:musicflow_app/core/theme/theme_service.dart';
import 'package:musicflow_app/core/config/api_config.dart';

import 'package:musicflow_app/core/theme/app_theme.dart';
import 'package:musicflow_app/core/services/app_settings_service.dart';
import 'package:musicflow_app/core/services/app_tab_service.dart';
import 'package:musicflow_app/core/services/deep_link_service.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/presentation/widgets/music_flow_floating_nav_bar.dart';
import 'package:musicflow_app/presentation/widgets/music_flow_backdrop.dart';
import 'package:musicflow_app/presentation/widgets/ai_floating_assistant_orb.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await ApiConfig.init();
  await ThemeService().init();
  await AppSettingsService().init();
  await LanguageService().init();
  runApp(const MusicFlowApp());
  if (ApiConfig.followsUsb) {
    ApiConfig.onEnvironmentChanged = () {
      AuthService.currentUserNotifier.value = null;
      if (GlobalAudioState().currentSong != null) GlobalAudioState().stop();
      DeepLinkService.navigatorKey.currentState?.pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const SplashScreen()),
        (_) => false,
      );
    };
    AppLifecycleListener(onResume: ApiConfig.watchUsb);
  }
  unawaited(_bootstrapAudioServices());
}

Future<void> _bootstrapAudioServices() async {
  try {
    await AudioPlayerService.init();
    GlobalAudioState().initialize();
  } catch (e) {
    debugPrint('AudioService init failed: $e');
  }
  await DeepLinkService.init();
}

class MusicFlowApp extends StatelessWidget {
  const MusicFlowApp({super.key});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: Listenable.merge([ThemeService(), LanguageService()]),
      builder: (context, child) {
        return MaterialApp(
          title: 'MusicFlow',
          navigatorKey: DeepLinkService.navigatorKey,
          debugShowCheckedModeBanner: false,
          themeMode: ThemeService().themeMode,
          theme: AppTheme.lightTheme,
          darkTheme: AppTheme.darkTheme,
          home: const SplashScreen(),
        );
      },
    );
  }
}


class MainScreen extends StatefulWidget {
  const MainScreen({super.key});

  @override
  State<MainScreen> createState() => MainScreenState();
}

class MainScreenState extends State<MainScreen> {
  int _currentIndex = 0;
  int _flowchartRefreshTrigger = 0;
  final GlobalAudioState _audioState = GlobalAudioState();
  final GlobalKey<LibraryScreenState> _libraryKey =
      GlobalKey<LibraryScreenState>();
  final List<Widget?> _tabCache = List<Widget?>.filled(5, null);

  @override
  void initState() {
    super.initState();
    _tabCache[0] = _buildTab(0);
    AppTabService().addListener(_onTabServiceChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      DeepLinkService.markReadyAndConsumePending();
    });
  }

  @override
  void dispose() {
    AppTabService().removeListener(_onTabServiceChanged);
    super.dispose();
  }

  void _onTabServiceChanged() {
    final tab = AppTabService().currentTab;
    if (_currentIndex != tab && mounted) {
      _handleTabTap(tab);
    }
  }

  void _handleTabTap(int index) {
    if (_tabCache[index] == null) {
      setState(() {
        _tabCache[index] = _buildTab(index);
      });
    }

    setState(() {
      _currentIndex = index;
      if (index == 1) {
        _flowchartRefreshTrigger++;
        _tabCache[1] = _buildTab(1);
      }
    });
    AppTabService().setTab(index);
    // Refresh Library khi chuyển sang tab Library
    if (index == 4) {
      _libraryKey.currentState?.refreshFavorites();
    }
  }

  Widget _buildTab(int index) {
    switch (index) {
      case 0:
        return HomeScreen(onSongTap: playSong, onPlayAll: playPlaylist);
      case 1:
        return FlowchartScreen(
          onSongTap: playSong,
          onPlayWithQueue: (songs, startIndex) =>
              playPlaylist(songs, startIndex: startIndex),
          refreshTrigger: _flowchartRefreshTrigger,
        );
      case 2:
        return SearchScreen(onSongTap: playSong);
      case 3:
        return AiAssistantScreen(onSongTap: playSong, onPlayAll: playPlaylist);
      case 4:
        return LibraryScreen(
          key: _libraryKey,
          onSongTap: playSong,
          onPlayAll: playPlaylist,
        );
      default:
        return const SizedBox.shrink();
    }
  }

  Widget _buildTabForIndex(int index) {
    final cachedTab = _tabCache[index];
    if (cachedTab != null) {
      return cachedTab;
    }

    final tab = _buildTab(index);
    _tabCache[index] = tab;
    return tab;
  }

  // Phát một bài hát đơn lẻ
  void playSong(Song song) {
    _audioState.playSong(song);
  }

  // Phát playlist từ vị trí chỉ định
  void playPlaylist(List<Song> songs, {int startIndex = 0}) {
    _audioState.playPlaylist(songs, startIndex: startIndex);
  }

  @override
  Widget build(BuildContext context) {
    final tabs = List<Widget>.generate(
      5,
      (index) => TickerMode(
        enabled: index == _currentIndex,
        child: HeroMode(
          enabled: index == _currentIndex,
          child: index == _currentIndex
              ? _buildTabForIndex(index)
              : (_tabCache[index] ?? const SizedBox.shrink()),
        ),
      ),
    );

    return MusicFlowBackdrop(
      child: Stack(
        children: [
          Scaffold(
            backgroundColor: Colors.transparent, // Let backdrop glow show through
            body: IndexedStack(index: _currentIndex, children: tabs),
            bottomNavigationBar: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Mini Player
                  AnimatedBuilder(
                    animation: _audioState,
                    builder: (context, child) {
                      if (_audioState.currentSong == null) {
                        return const SizedBox.shrink();
                      }

                      return MiniPlayer(
                        isPlaying: _audioState.isPlaying,
                        songTitle: _audioState.currentSong!.title,
                        artist: _audioState.currentSong!.artists.join(', '),
                        song: _audioState.currentSong,
                        progress: _audioState.progress,
                        playlist: _audioState.playlist,
                        currentIndex: _audioState.currentIndex,
                        onPlayPause: _audioState.togglePlayPause,
                        onNext: _audioState.playNext,
                        onPrevious: _audioState.playPrevious,
                        onPlaylistItemTap: _audioState.playAtIndex,
                        onClose: _audioState.stop,
                      );
                    },
                  ),
                  // Custom Floating Navigation Bar
                  MusicFlowFloatingNavBar(
                    currentIndex: _currentIndex,
                    onTap: _handleTabTap,
                    items: [
                      FloatingNavBarItem(
                        icon: Icons.home_outlined,
                        activeIcon: Icons.home_rounded,
                        label: LanguageService().tr('nav.home'),
                      ),
                      FloatingNavBarItem(
                        icon: Icons.trending_up_rounded,
                        activeIcon: Icons.trending_up_rounded,
                        label: LanguageService().tr('nav.trending'),
                      ),
                      FloatingNavBarItem(
                        icon: Icons.search_rounded,
                        activeIcon: Icons.search_rounded,
                        label: LanguageService().tr('nav.search'),
                      ),
                      FloatingNavBarItem(
                        icon: Icons.auto_awesome_outlined,
                        activeIcon: Icons.auto_awesome_rounded,
                        label: LanguageService().tr('nav.aiAssistant'),
                      ),
                      FloatingNavBarItem(
                        icon: Icons.library_music_outlined,
                        activeIcon: Icons.library_music_rounded,
                        label: LanguageService().tr('nav.library'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          // Floating AI Assistant Orb (Always on top of entire screen, like oil on water)
          AnimatedBuilder(
            animation: AppSettingsService(),
            builder: (context, _) {
              if (!AppSettingsService().isFloatingAiEnabled || _currentIndex == 3) {
                return const SizedBox.shrink();
              }
              return AiFloatingAssistantOrb(
                onSongTap: playSong,
                onPlayAll: playPlaylist,
              );
            },
          ),
        ],
      ),
    );
  }
}
