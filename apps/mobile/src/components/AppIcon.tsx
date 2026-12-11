import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ColorValue, StyleProp, TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import paths from '../../../../packages/icons/icons.json';
import { COLORS } from '../theme/tokens';

export type AppIconName = keyof typeof paths;

type AppIconProps = {
  name: AppIconName;
  size?: number;
  color?: ColorValue;
  filled?: boolean;
};

export function AppIcon({ name, size = 24, color = COLORS.navy, filled = false }: AppIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      {paths[name].map((path) => <Path key={path} d={path} />)}
    </Svg>
  );
}

type IconLabelProps = {
  icon: AppIconName;
  children: ReactNode;
  size?: number;
  textStyle?: StyleProp<TextStyle>;
};

export function IconLabel({ icon, children, size = 16, textStyle }: IconLabelProps) {
  const color = StyleSheet.flatten(textStyle)?.color ?? COLORS.navy;

  return (
    <View style={styles.row}>
      <AppIcon name={icon} size={size} color={color} />
      <Text style={[styles.label, textStyle]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  label: { flexShrink: 1 },
});
