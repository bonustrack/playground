import { StyleSheet, View, type ViewProps } from 'react-native';

const styles = StyleSheet.create({ container: { flex: 1 } });

export function GestureHandlerRootView({ style, ...rest }: ViewProps): React.ReactElement {
  return <View style={style ?? styles.container} {...rest} />;
}
