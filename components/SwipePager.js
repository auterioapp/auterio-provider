import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

// Tabs over pages you can swipe between, as in the customer app (its
// components/orders/SwipePager, the Receipts tabs): a grey bar, a white
// indicator that slides with the pages, and each label's color following it
// (tabTextColor → activeTabTextColor), so a label turns blue only once the
// indicator is under it. No vibration on a tap or a swipe.
//
// barInset: the bar's padding, where the indicator sits. A tab's count shows
// in a small pill beside its label.
export default function SwipePager({ tabs, activeKey, onChange, children, tabBarStyle, tabStyle, tabTextStyle, tabTextColor = '#5E646D', activeTabTextColor = '#0053AD', indicatorStyle, barInset = 4, pagerStyle, pageStyle }) {
  const pages = Array.isArray(children) ? children : [children];
  const [pagerWidth, setPagerWidth] = useState(0);
  const [tabBarWidth, setTabBarWidth] = useState(0);
  const scrollRef = useRef(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const activeIndex = Math.max(0, tabs.findIndex(tab => tab.key === activeKey));
  const shownIndexRef = useRef(activeIndex);
  const scrollDrivenIndexRef = useRef(null);
  // The page a tapped tab is scrolling to: until it gets there the scroll isn't
  // a swipe, so the pages it passes don't change the tab.
  const tapTargetRef = useRef(null);
  const tabWidth = tabBarWidth ? (tabBarWidth - barInset * 2) / tabs.length : 0;

  useEffect(() => {
    if (!pagerWidth) return;
    shownIndexRef.current = activeIndex;
    if (scrollDrivenIndexRef.current === activeIndex) {
      scrollDrivenIndexRef.current = null;
      return;
    }
    scrollRef.current?.scrollTo({ x: activeIndex * pagerWidth, animated: true });
  }, [activeIndex, pagerWidth]);

  // Ends a tapped tab's scroll once the page is there; true while it's still going.
  const followingTap = (offsetX) => {
    if (tapTargetRef.current == null) return false;
    if (Math.abs(offsetX - tapTargetRef.current * pagerWidth) < 2) tapTargetRef.current = null;
    return true;
  };

  const commitIndex = (nextIndex) => {
    if (nextIndex === shownIndexRef.current) return;
    shownIndexRef.current = nextIndex;
    scrollDrivenIndexRef.current = nextIndex;
    onChange(tabs[nextIndex].key);
  };

  const indexAt = (offsetX) => Math.max(0, Math.min(tabs.length - 1, Math.round(offsetX / pagerWidth)));

  // The indicator and the labels follow the scroll on the native side (no JS on
  // each frame); the tab itself changes only once the pages settle, so the screen
  // isn't re-rendered halfway through a swipe (that made the indicator stutter).
  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { x: scrollX } } }],
    { useNativeDriver: true },
  );

  const syncActivePage = (event) => {
    if (!pagerWidth) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    if (followingTap(offsetX)) return;
    commitIndex(indexAt(offsetX));
  };

  // A tap: the pages scroll to it (the effect above).
  const selectTab = (tabKey) => {
    const index = tabs.findIndex(tab => tab.key === tabKey);
    if (index < 0 || index === activeIndex) return;
    tapTargetRef.current = pagerWidth ? index : null;
    onChange(tabKey);
  };

  return (
    <View>
      <View style={[styles.bar, tabBarStyle]} onLayout={event => setTabBarWidth(event.nativeEvent.layout.width)}>
        {!!tabWidth && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.indicator,
              { left: barInset, top: barInset, bottom: barInset },
              indicatorStyle,
              {
                width: tabWidth,
                transform: [{
                  translateX: scrollX.interpolate({
                    inputRange: tabs.map((_, index) => index * Math.max(1, pagerWidth)),
                    outputRange: tabs.map((_, index) => index * tabWidth),
                    extrapolate: 'clamp',
                  }),
                }],
              },
            ]}
          />
        )}
        {tabs.map((tab, index) => {
          const isActive = activeIndex === index;
          const color = pagerWidth ? scrollX.interpolate({
            inputRange: [(index - 1) * pagerWidth, index * pagerWidth, (index + 1) * pagerWidth],
            outputRange: [tabTextColor, activeTabTextColor, tabTextColor],
            extrapolate: 'clamp',
          }) : (isActive ? activeTabTextColor : tabTextColor);
          return (
            <TouchableOpacity key={tab.key} style={[styles.tab, tabStyle]} onPress={() => selectTab(tab.key)} activeOpacity={0.84}>
              <Animated.Text style={[styles.tabText, tabTextStyle, { color }]} numberOfLines={1}>{tab.label}</Animated.Text>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <View style={styles.count}>
                  <Animated.Text style={[styles.countText, { color }]}>{tab.count}</Animated.Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={[styles.pager, pagerStyle]} onLayout={event => setPagerWidth(event.nativeEvent.layout.width)}>
        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          directionalLockEnabled
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          contentContainerStyle={styles.track}
          onScroll={handleScroll}
          onScrollBeginDrag={() => { tapTargetRef.current = null; }}
          onMomentumScrollEnd={syncActivePage}
        >
          {pages.map((page, index) => (
            <View key={tabs[index]?.key || index} style={[styles.page, pageStyle, pagerWidth ? { width: pagerWidth } : null]}>
              {page}
            </View>
          ))}
        </Animated.ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // As the customer app's Receipts tabs.
  bar: { flexDirection: 'row', alignItems: 'center', height: 34, backgroundColor: '#E9EDF2', borderRadius: 10, padding: 4, marginBottom: 12 },
  indicator: { position: 'absolute', borderRadius: 7, backgroundColor: '#FFFFFF', shadowColor: '#001941', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  tab: { flex: 1, height: 26, borderRadius: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 4, zIndex: 1 },
  tabText: { fontSize: 13, fontWeight: '700' },
  count: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,83,173,0.10)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  countText: { fontSize: 12, fontWeight: '800' },
  pager: { overflow: 'hidden' },
  track: { flexDirection: 'row', alignItems: 'flex-start' },
  page: { flexShrink: 0 },
});
