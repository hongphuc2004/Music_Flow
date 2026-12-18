import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import 'rive/rive_nav_icon.dart';

class MusicFlowFloatingNavBar extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onTap;
  final List<FloatingNavBarItem> items;

  const MusicFlowFloatingNavBar({
    super.key,
    required this.currentIndex,
    required this.onTap,
    required this.items,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    final accent = isDark ? const Color(0xffc4bdff) : const Color(0xff5044cb);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Material(
        elevation: 5,
        shadowColor: Colors.black26,
        color: isDark ? AppColors.darkSurface : AppColors.lightSurface,
        borderRadius: BorderRadius.circular(26),
        clipBehavior: Clip.antiAlias,
        child: SizedBox(
          height: 68,
          child: Row(
            children: [
              for (final (index, item) in items.indexed)
                Expanded(
                  child: Semantics(
                    selected: index == currentIndex,
                    button: true,
                    child: InkWell(
                      onTap: () => onTap(index),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          AnimatedContainer(
                            duration: AppDurations.hover,
                            curve: Curves.easeOutCubic,
                            width: index == currentIndex ? 48 : 32,
                            height: 32,
                            decoration: BoxDecoration(
                              color: accent.withValues(
                                alpha: index == currentIndex ? .16 : 0,
                              ),
                              borderRadius: BorderRadius.circular(18),
                            ),
                            child: Center(
                              child: RiveNavIcon(
                                index: index,
                                isSelected: index == currentIndex,
                                icon: item.icon,
                                activeIcon: item.activeIcon,
                                activeColor: accent,
                                inactiveColor: isDark
                                    ? AppColors.darkTextSecondary
                                    : AppColors.lightTextSecondary,
                                size: 21,
                              ),
                            ),
                          ),
                          const SizedBox(height: 3),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 2),
                            child: SizedBox(
                              height: 16,
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  item.label,
                                  maxLines: 1,
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: index == currentIndex
                                        ? accent
                                        : theme.colorScheme.onSurfaceVariant,
                                    fontWeight: index == currentIndex
                                        ? FontWeight.w800
                                        : FontWeight.w500,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class FloatingNavBarItem {
  final IconData icon;
  final IconData activeIcon;
  final String label;

  const FloatingNavBarItem({
    required this.icon,
    required this.activeIcon,
    required this.label,
  });
}
