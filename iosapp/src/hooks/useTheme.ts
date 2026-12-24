import { Colors, type ThemePalette } from '@/constants/theme';
import { useColorScheme } from '@/hooks/useColorScheme';

export function useTheme(): ThemePalette {
  const scheme = useColorScheme();
  return Colors[scheme === 'dark' ? 'dark' : 'light'];
}
