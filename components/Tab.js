import { View, Text } from 'react-native';
import UiIcon from './UiIcon';
import styles from '../appStyles';

function Tab({ icon, label, active, badge }) {
  return (
    <View style={styles.tabItem} pointerEvents="none">
      <View>
        {/* The selected tab's icon is filled, the others outlined. */}
        <UiIcon name={`tab-${icon}-${active ? 'filled' : 'outline'}`} size={24} color={active ? '#0053AD' : '#001941'} />
        {!!badge && <View style={styles.tabBadge}><Text style={styles.tabBadgeText}>{badge}</Text></View>}
      </View>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </View>
  );
}

export default Tab;
