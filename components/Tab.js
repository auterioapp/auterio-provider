import { Animated, View, Text } from 'react-native';
import UiIcon from './UiIcon';
import styles from '../appStyles';

// lit: 0..1, how selected the tab looks (the drop's position, so it lights up under the
// finger while dragging with no re-render). Without it, active decides.
function Tab({ icon, label, active, badge, lit }) {
  const on = lit ?? (active ? 1 : 0);
  const off = typeof on === 'number' ? 1 - on : Animated.subtract(1, on);
  return (
    <View style={styles.tabItem} pointerEvents="none">
      <View>
        {/* The selected tab's icon is filled and blue, the others outlined. */}
        <Animated.View style={{ opacity: off }}>
          <UiIcon name={`tab-${icon}-outline`} size={27} color="#001941" />
        </Animated.View>
        <Animated.View style={[styles.tabLitLayer, { opacity: on }]}>
          <UiIcon name={`tab-${icon}-filled`} size={27} color="#0053AD" />
        </Animated.View>
        {!!badge && <View style={styles.tabBadge}><Text style={styles.tabBadgeText}>{badge}</Text></View>}
      </View>
      <View>
        <Animated.Text style={[styles.tabLabel, { opacity: off }]}>{label}</Animated.Text>
        <Animated.Text style={[styles.tabLabel, styles.tabLabelActive, styles.tabLitLayer, { opacity: on }]}>{label}</Animated.Text>
      </View>
    </View>
  );
}

export default Tab;
