import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '../components/AppIcon';
import VerifiedBadge from '../components/VerifiedBadge';
import DocumentsScreen from './DocumentsScreen';
import { dayLabel, kindOf, loadNotifications, markNotificationsRead, timeAgo } from '../utils/notificationsApi';

// The bell: what happened with requests, jobs, reviews and the account, newest
// first, by day. Opening one marks it read and takes the provider to it
// (onOpen answers false when it's gone, e.g. a request someone else took).
export default function NotificationsScreen({ visible, onClose, onOpen, onUnreadChange, providerId, isDemo, onDocumentsChanged }) {
  // A document notification opens Documents right here, sliding in over the list
  // (back returns to it): no switch of tabs behind the bell.
  const [docsOpen, setDocsOpen] = useState(false);
  useEffect(() => { if (!visible) setDocsOpen(false); }, [visible]);
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  // Ones that couldn't be opened: they say so in place.
  const [gone, setGone] = useState({});

  const load = useCallback(async ({ pull = false } = {}) => {
    pull ? setRefreshing(true) : setLoading(true);
    try {
      const data = await loadNotifications();
      setItems(data?.notifications || []);
      setMore(!!data?.more);
      setFailed(false);
      onUnreadChange?.(Number(data?.unread) || 0);
    } catch (_) {
      setFailed(true);
    }
    pull ? setRefreshing(false) : setLoading(false);
  }, [onUnreadChange]);

  useEffect(() => {
    if (visible) { setGone({}); load(); }
  }, [visible, load]);

  const loadMore = async () => {
    if (!more || loadingMore || !items.length) return;
    setLoadingMore(true);
    try {
      const data = await loadNotifications({ before: items[items.length - 1].createdAt });
      setItems(current => [...current, ...(data?.notifications || [])]);
      setMore(!!data?.more);
    } catch (_) {}
    setLoadingMore(false);
  };

  const unread = items.filter(item => !item.read).length;

  const markAll = async () => {
    setItems(current => current.map(item => ({ ...item, read: true })));
    try { onUnreadChange?.(await markNotificationsRead()); } catch (_) {}
  };

  const open = async (item) => {
    if (!item.read) {
      setItems(current => current.map(entry => (entry.id === item.id ? { ...entry, read: true } : entry)));
      markNotificationsRead([item.id]).then(n => onUnreadChange?.(n)).catch(() => {});
    }
    if (item.type === 'document_update' && providerId) { setDocsOpen(true); return; }
    const opened = await onOpen?.(item);
    if (opened === false) setGone(current => ({ ...current, [item.id]: true }));
  };

  // Rows with a day heading before the first of each day.
  const rows = [];
  let lastDay = null;
  for (const item of items) {
    const day = dayLabel(item.createdAt);
    if (day !== lastDay) { rows.push({ key: `day-${day}`, day }); lastDay = day; }
    rows.push({ key: item.id, item });
  }

  const renderRow = ({ item: row }) => {
    if (row.day) return <Text style={styles.day}>{row.day}</Text>;
    const { item } = row;
    const kind = kindOf(item);
    return (
      <TouchableOpacity style={[styles.row, !item.read && styles.rowUnread]} activeOpacity={0.85} onPress={() => open(item)}>
        <View style={[styles.icon, { backgroundColor: kind.color + '1A' }]}>
          {/* "You're approved": the mark by their business name in Profile. */}
          {item.type === 'verification_update' && item.data?.status === 'verified'
            ? <VerifiedBadge size={22} />
            : <AppIcon name={kind.icon} size={20} color={kind.color} />}
        </View>
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
            <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
          </View>
          {!!item.body && <Text style={styles.text} numberOfLines={3}>{item.body}</Text>}
          {gone[item.id] && <Text style={styles.gone}>This is no longer available.</Text>}
        </View>
        {!item.read && <View style={styles.dot} />}
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => (docsOpen ? setDocsOpen(false) : onClose())}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} activeOpacity={0.7} accessibilityLabel="Back">
            <AppIcon name="arrow-back" size={22} color="#001941" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Notifications</Text>
          <TouchableOpacity onPress={markAll} disabled={!unread} style={styles.markAll} activeOpacity={0.7}>
            <Text style={[styles.markAllText, !unread && styles.markAllOff]}>Mark all read</Text>
          </TouchableOpacity>
        </View>

        {loading && !items.length ? (
          <View style={styles.center}><ActivityIndicator color="#0053AD" /></View>
        ) : failed && !items.length ? (
          <View style={styles.center}>
            <AppIcon name="cloud-offline-outline" size={40} color="#C8CDD4" />
            <Text style={styles.emptyTitle}>Couldn't load notifications</Text>
            <TouchableOpacity onPress={() => load()} activeOpacity={0.8}><Text style={styles.retry}>Try again</Text></TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={row => row.key}
            renderItem={renderRow}
            contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }, !rows.length && styles.listEmpty]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ pull: true })} tintColor="#0053AD" />}
            onEndReached={loadMore}
            onEndReachedThreshold={0.4}
            ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginTop: 12 }} color="#0053AD" /> : null}
            ListEmptyComponent={(
              <View style={styles.center}>
                <AppIcon name="notifications-outline" size={40} color="#C8CDD4" />
                <Text style={styles.emptyTitle}>No notifications yet</Text>
                <Text style={styles.emptySub}>New requests, customer answers and reviews will show up here.</Text>
              </View>
            )}
          />
        )}
      </View>
      <DocumentsScreen inline visible={docsOpen} onClose={() => setDocsOpen(false)} providerId={providerId} isDemo={isDemo} onChanged={onDocumentsChanged} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F2F5F9' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, color: '#001941', fontSize: 18, fontWeight: '800', marginLeft: 4 },
  markAll: { paddingHorizontal: 6, paddingVertical: 8 },
  markAllText: { color: '#0053AD', fontSize: 14, fontWeight: '700' },
  markAllOff: { color: '#B7C1D7' },
  list: { paddingHorizontal: 16 },
  listEmpty: { flexGrow: 1 },
  day: { color: '#5E646D', fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 8, marginLeft: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#ECEEF0', padding: 14, marginBottom: 8 },
  rowUnread: { backgroundColor: '#EEF5FD', borderColor: '#D6E6F8' },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, color: '#001941', fontSize: 15, fontWeight: '700' },
  time: { color: '#5E646D', fontSize: 12, fontWeight: '600' },
  text: { color: '#5E646D', fontSize: 13, lineHeight: 18, marginTop: 3 },
  gone: { color: '#DC2626', fontSize: 12, fontWeight: '600', marginTop: 6 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#0053AD', marginTop: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 10 },
  emptyTitle: { color: '#001941', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptySub: { color: '#5E646D', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  retry: { color: '#0053AD', fontSize: 15, fontWeight: '700' },
});
