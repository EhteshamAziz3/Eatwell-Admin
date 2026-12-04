import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useCallback, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Linking,
    Modal,
    Platform,
    Pressable,
    RefreshControl,
    SafeAreaView,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';

import api, { API_BASE_URL } from '../services/api';
import { useAuthStore } from '../store/auth';

type Status =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';
type Payment = 'pending' | 'paid' | 'failed';
type FoodItem = {
  foodId?: string;
  name?: string;
  image?: string;
  price?: number;
  quantity?: number;
};
type Address = {
  label?: string;
  fullAddress?: string;
  landmark?: string;
  city?: string;
  state?: string;
  pincode?: string;
};
type Customer = {
  _id?: string;
  name?: string;
  phone?: string;
  email?: string;
};
type Order = {
  _id: string;
  items?: FoodItem[];
  user?: Customer | string | null;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: Address;
  subtotal?: number;
  deliveryFee?: number;
  totalAmount?: number;
  paymentMethod?: string;
  paymentStatus?: Payment | string;
  paymentId?: string;
  paymentScreenshot?: string;
  orderStatus?: Status | string;
  orderType?: string;
  estimatedDeliveryMinutes?: number;
  estimatedDeliveryTime?: string;
  createdAt?: string;
  updatedAt?: string;
};

const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

const C = {
  bg: '#F6F5F2',
  white: '#FFFFFF',
  ink: '#20211F',
  muted: '#858780',
  subtle: '#A5A69F',
  orange: '#F59E0B',
  orangeDark: '#D97706',
  orangeSoft: '#FFF3D9',
  green: '#16865B',
  greenSoft: '#E5F5EC',
  blue: '#3B66A8',
  blueSoft: '#EAF0FF',
  purple: '#7C3AED',
  purpleSoft: '#F3E8FF',
  red: '#D94B4B',
  redSoft: '#FCEAEA',
  border: '#ECEBE6',
  dark: '#242522',
};

const FILTERS: { key: 'all' | 'active' | Status; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'pending', label: 'New' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'out_for_delivery', label: 'On the way' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
];

const PROGRESS_STEPS: { key: Status; label: string }[] = [
  { key: 'confirmed', label: 'Accepted' },
  { key: 'preparing', label: 'Kitchen' },
  { key: 'out_for_delivery', label: 'On Way' },
  { key: 'delivered', label: 'Delivered' },
];

const NEXT_STEP: Partial<
  Record<Status, { next: Status; label: string; icon: keyof typeof Ionicons.glyphMap }>
> = {
  pending: { next: 'confirmed', label: 'Accept Order', icon: 'checkmark-circle-outline' },
  confirmed: { next: 'preparing', label: 'Start Preparing', icon: 'flame-outline' },
  preparing: { next: 'out_for_delivery', label: 'Dispatch Rider', icon: 'bicycle-outline' },
  out_for_delivery: { next: 'delivered', label: 'Mark Delivered', icon: 'flag-outline' },
};

const money = (n?: number) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const idShort = (id: string) => id.slice(-7).toUpperCase();

const statusLabel = (s?: string) =>
  (s || 'pending').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const statusTheme = (s?: string) => {
  switch (s) {
    case 'confirmed':
      return { color: C.blue, bg: C.blueSoft };
    case 'preparing':
      return { color: C.purple, bg: C.purpleSoft };
    case 'out_for_delivery':
      return { color: C.orangeDark, bg: C.orangeSoft };
    case 'delivered':
      return { color: C.green, bg: C.greenSoft };
    case 'cancelled':
      return { color: C.red, bg: C.redSoft };
    default:
      return { color: C.orangeDark, bg: C.orangeSoft };
  }
};

const dateLabel = (s?: string) => {
  if (!s) return 'Time unavailable';
  const d = new Date(s);
  return Number.isNaN(d.getTime())
    ? 'Time unavailable'
    : d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
};

const etaText = (o: Order) => {
  if (o.orderStatus === 'delivered') return 'Delivered';
  if (o.orderStatus === 'cancelled') return 'Cancelled';
  if (o.estimatedDeliveryTime) {
    const eta = new Date(o.estimatedDeliveryTime);
    if (!Number.isNaN(eta.getTime())) {
      const diffMins = Math.round((eta.getTime() - Date.now()) / 60000);
      const clock = eta.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      if (diffMins > 0) return `ETA ${clock} (${diffMins}m left)`;
      return `Due ${clock}`;
    }
  }
  return `${o.estimatedDeliveryMinutes || 25} min est.`;
};

const customerOf = (o: Order) => {
  const u = o.user && typeof o.user === 'object' ? o.user : null;
  return {
    name: o.customerName || u?.name || 'Online Customer',
    phone: o.customerPhone || u?.phone || '',
  };
};

const addressOf = (o: Order) => {
  const a = o.deliveryAddress;
  if (!a || !a.fullAddress) return 'Delivery address not provided';
  return [
    a.label ? `[${a.label}] ${a.fullAddress}` : a.fullAddress,
    a.landmark ? `Landmark: ${a.landmark}` : '',
    [a.city, a.state, a.pincode].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join('\n');
};

const imageUrl = (s?: string) =>
  !s ? '' : /^https?:\/\//i.test(s) ? s : `${API_ORIGIN}${s.startsWith('/') ? '' : '/'}${s}`;

export default function DeliveryScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | Status>('all');
  const [todayOnly, setTodayOnly] = useState(false);
  const [selected, setSelected] = useState<Order | null>(null);
  const [showPaymentImage, setShowPaymentImage] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);

  const loadOrders = useCallback(
    async (loader = true, silent = false) => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        if (loader) setLoading(true);
        const res = await api.get('/orders/admin/all', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const allOrders: Order[] = Array.isArray(res.data?.orders) ? res.data.orders : [];
        const deliveryOrders = allOrders.filter(
          (o) => o.orderType?.toLowerCase() !== 'offline',
        );
        setOrders(deliveryOrders);
        setLastSynced(new Date());
      } catch (e: any) {
        console.error('Delivery orders fetch:', e?.response?.data || e);
        if (!silent) {
          Alert.alert(
            'Unable to load orders',
            e?.response?.data?.message ||
              'Check the admin orders endpoint and login session.',
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      void loadOrders(true, false);
      const timer = setInterval(() => {
        void loadOrders(false, true);
      }, 15000);
      return () => clearInterval(timer);
    }, [loadOrders]),
  );

  const baseOrders = useMemo(() => {
    if (!todayOnly) return orders;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return orders.filter((o) => o.createdAt && new Date(o.createdAt) >= start);
  }, [orders, todayOnly]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseOrders.filter((o) => {
      const statusOK =
        filter === 'all'
          ? true
          : filter === 'active'
            ? ['pending', 'confirmed', 'preparing', 'out_for_delivery'].includes(
                String(o.orderStatus),
              )
            : o.orderStatus === filter;
      const c = customerOf(o);
      const text = [
        o._id,
        idShort(o._id),
        c.name,
        c.phone,
        o.deliveryAddress?.fullAddress || '',
        o.deliveryAddress?.city || '',
        ...(o.items || []).map((i) => i.name || ''),
      ]
        .join(' ')
        .toLowerCase();
      return statusOK && (!q || text.includes(q));
    });
  }, [baseOrders, filter, search]);

  const stats = useMemo(
    () => ({
      total: baseOrders.length,
      pending: baseOrders.filter((o) => o.orderStatus === 'pending').length,
      onWay: baseOrders.filter((o) => o.orderStatus === 'out_for_delivery').length,
      delivered: baseOrders.filter((o) => o.orderStatus === 'delivered').length,
      payPending: baseOrders.filter(
        (o) => o.paymentStatus === 'pending' && o.orderStatus !== 'cancelled',
      ).length,
    }),
    [baseOrders],
  );

  const updateStatus = async (order: Order, next: Status) => {
    if (!token || busy) return;
    const perform = async () => {
      try {
        setBusy(order._id);
        await api.patch(
          `/orders/admin/${order._id}/status`,
          { orderStatus: next },
          { headers: { Authorization: `Bearer ${token}` } },
        );
        setOrders((old) =>
          old.map((o) => (o._id === order._id ? { ...o, orderStatus: next } : o)),
        );
        setSelected((old) =>
          old?._id === order._id ? { ...old, orderStatus: next } : old,
        );
      } catch (e: any) {
        Alert.alert(
          'Status update failed',
          e?.response?.data?.message || 'Please try again.',
        );
      } finally {
        setBusy(null);
      }
    };

    Alert.alert(
      next === 'cancelled' ? 'Cancel this order?' : 'Update delivery status?',
      `Order #${idShort(order._id)} → ${statusLabel(next)}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: next === 'cancelled' ? 'Yes, Cancel' : 'Update',
          style: next === 'cancelled' ? 'destructive' : 'default',
          onPress: () => void perform(),
        },
      ],
    );
  };

  const updatePayment = async (order: Order, paymentStatus: Payment) => {
    if (!token || busy) return;
    Alert.alert(
      'Update payment status?',
      `Mark order #${idShort(order._id)} payment as ${paymentStatus.toUpperCase()}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: () =>
            void (async () => {
              try {
                setBusy(order._id);
                await api.patch(
                  `/orders/admin/${order._id}/payment`,
                  { paymentStatus, paymentId: order.paymentId },
                  { headers: { Authorization: `Bearer ${token}` } },
                );
                setOrders((old) =>
                  old.map((o) =>
                    o._id === order._id ? { ...o, paymentStatus } : o,
                  ),
                );
                setSelected((old) =>
                  old?._id === order._id ? { ...old, paymentStatus } : old,
                );
              } catch (e: any) {
                Alert.alert(
                  'Payment update failed',
                  e?.response?.data?.message || 'Please try again.',
                );
              } finally {
                setBusy(null);
              }
            })(),
        },
      ],
    );
  };

  const callCustomer = (phone: string) => {
    if (!phone) {
      Alert.alert('Phone unavailable', 'No customer phone number is saved.');
      return;
    }
    Linking.openURL(`tel:${phone}`).catch(() =>
      Alert.alert('Unable to call', 'Could not open phone app.'),
    );
  };

  const whatsAppCustomer = (order: Order) => {
    const { name, phone } = customerOf(order);
    const digits = phone.replace(/\D/g, '');
    if (!digits) {
      Alert.alert('Phone unavailable', 'No customer phone number is saved.');
      return;
    }
    const formatted = digits.length === 10 ? `91${digits}` : digits;
    const msg = `Hi ${name}, your EatWell order #${idShort(order._id)} (${money(
      order.totalAmount,
    )}) is currently *${statusLabel(order.orderStatus)}*.`;
    Linking.openURL(
      `https://wa.me/${formatted}?text=${encodeURIComponent(msg)}`,
    ).catch(() =>
      Alert.alert('WhatsApp unavailable', 'Could not open WhatsApp.'),
    );
  };

  const openMap = (order: Order) => {
    const address = addressOf(order).replace(/\n/g, ', ');
    if (address === 'Delivery address not provided') {
      Alert.alert('Address unavailable', address);
      return;
    }
    Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`,
    ).catch(() => Alert.alert('Unable to open map', 'Could not open Maps.'));
  };

  const renderProgressBar = (status?: string) => {
    if (!status || status === 'cancelled') return null;
    const currentIdx = PROGRESS_STEPS.findIndex((st) => st.key === status);

    return (
      <View style={s.progressWrap}>
        {PROGRESS_STEPS.map((step, idx) => {
          const reached = currentIdx >= idx;
          const isLast = idx === PROGRESS_STEPS.length - 1;
          return (
            <View key={step.key} style={s.progressStep}>
              <View style={s.progressTop}>
                <View
                  style={[
                    s.progressDot,
                    reached && { backgroundColor: C.green, borderColor: C.green },
                  ]}
                >
                  {reached ? (
                    <Ionicons name="checkmark" size={10} color={C.white} />
                  ) : null}
                </View>
                {!isLast ? (
                  <View
                    style={[
                      s.progressLine,
                      currentIdx > idx && { backgroundColor: C.green },
                    ]}
                  />
                ) : null}
              </View>
              <Text
                style={[
                  s.progressLabel,
                  reached && { color: C.ink, fontWeight: '800' },
                ]}
              >
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
    );
  };

  const renderOrderCard = (o: Order) => {
    const c = customerOf(o);
    const count = (o.items || []).reduce(
      (n, i) => n + Number(i.quantity || 0),
      0,
    );
    const step = NEXT_STEP[o.orderStatus as Status];
    const theme = statusTheme(o.orderStatus);
    const isPayPaid = o.paymentStatus === 'paid';

    return (
      <Pressable
        key={o._id}
        onPress={() => setSelected(o)}
        style={({ pressed }) => [s.card, pressed && s.pressed]}
      >
        {/* TOP ROW: ID + STATUS + ETA */}
        <View style={s.rowBetween}>
          <View style={{ flex: 1 }}>
            <View style={s.idRow}>
              <Text style={s.orderId}>#{idShort(o._id)}</Text>
              <View style={s.etaChip}>
                <Ionicons name="time-outline" size={11} color={C.orangeDark} />
                <Text style={s.etaText}>{etaText(o)}</Text>
              </View>
            </View>
            <Text style={s.muted}>{dateLabel(o.createdAt)}</Text>
          </View>

          <View style={[s.badge, { backgroundColor: theme.bg }]}>
            <View style={[s.dot, { backgroundColor: theme.color }]} />
            <Text style={[s.badgeText, { color: theme.color }]}>
              {statusLabel(o.orderStatus)}
            </Text>
          </View>
        </View>

        {/* STEP PROGRESS BAR */}
        {renderProgressBar(o.orderStatus)}

        <View style={s.separator} />

        {/* CUSTOMER + CALL / MAPS */}
        <View style={s.row}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>
              {(c.name.trim()[0] || 'C').toUpperCase()}
            </Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text style={s.customerName} numberOfLines={1}>
              {c.name}
            </Text>
            <Text style={s.muted}>{c.phone || 'Phone not provided'}</Text>
          </View>

          <View style={s.quickActionRow}>
            {!!c.phone && (
              <Pressable
                style={s.iconCircleBtn}
                onPress={() => callCustomer(c.phone)}
              >
                <Ionicons name="call" size={15} color={C.green} />
              </Pressable>
            )}
            <Pressable
              style={[s.iconCircleBtn, { backgroundColor: C.blueSoft }]}
              onPress={() => openMap(o)}
            >
              <Ionicons name="navigate" size={15} color={C.blue} />
            </Pressable>
          </View>
        </View>

        {/* ADDRESS */}
        <View style={[s.row, { alignItems: 'flex-start', marginTop: 11 }]}>
          <Ionicons
            name="location-outline"
            size={16}
            color={C.orangeDark}
            style={{ marginTop: 1 }}
          />
          <Text style={[s.address, { flex: 1 }]} numberOfLines={2}>
            {addressOf(o).replace(/\n/g, ', ')}
          </Text>
        </View>

        {/* ITEMS BOX */}
        <View style={s.itemsBox}>
          <Text style={s.itemsText} numberOfLines={2}>
            {(o.items || [])
              .map((i) => `${i.name || 'Item'} × ${i.quantity || 1}`)
              .join(' • ') || 'No items'}
          </Text>
          <View style={s.countPill}>
            <Text style={s.countPillText}>
              {count} item{count === 1 ? '' : 's'}
            </Text>
          </View>
        </View>

        {/* FOOTER: TOTAL + PAYMENT + ACTION */}
        <View style={[s.rowBetween, { marginTop: 14, flexWrap: 'wrap', gap: 10 }]}>
          <View>
            <View style={s.amountRow}>
              <Text style={s.total}>{money(o.totalAmount)}</Text>
              <View
                style={[
                  s.payBadge,
                  { backgroundColor: isPayPaid ? C.greenSoft : C.orangeSoft },
                ]}
              >
                <Text
                  style={[
                    s.payBadgeText,
                    { color: isPayPaid ? C.green : C.orangeDark },
                  ]}
                >
                  {(o.paymentMethod || 'UPI').toUpperCase()} ·{' '}
                  {statusLabel(o.paymentStatus)}
                </Text>
              </View>
            </View>
          </View>

          {step ? (
            <Pressable
              disabled={busy === o._id}
              style={[s.primaryBtn, busy === o._id && { opacity: 0.6 }]}
              onPress={() => updateStatus(o, step.next)}
            >
              {busy === o._id ? (
                <ActivityIndicator color={C.white} size="small" />
              ) : (
                <>
                  <Ionicons name={step.icon} size={16} color={C.white} />
                  <Text style={s.primaryText}>{step.label}</Text>
                </>
              )}
            </Pressable>
          ) : (
            <View
              style={[
                s.closedBadge,
                {
                  backgroundColor:
                    o.orderStatus === 'delivered' ? C.greenSoft : C.redSoft,
                },
              ]}
            >
              <Text
                style={[
                  s.closedText,
                  {
                    color: o.orderStatus === 'delivered' ? C.green : C.red,
                  },
                ]}
              >
                {o.orderStatus === 'delivered' ? '✓ Delivered' : '✕ Cancelled'}
              </Text>
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={s.page}>
        {/* HEADER */}
        <View style={s.header}>
          <Pressable
            style={s.backBtn}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={20} color={C.ink} />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>EATWELL · DISPATCH CENTER</Text>
            <Text style={s.title}>Delivery Hub</Text>
          </View>

          <Pressable
            style={[s.todayToggle, todayOnly && s.todayToggleActive]}
            onPress={() => setTodayOnly((prev) => !prev)}
          >
            <Text
              style={[
                s.todayToggleText,
                todayOnly && s.todayToggleTextActive,
              ]}
            >
              Today
            </Text>
          </Pressable>

          <Pressable
            style={s.refreshBtn}
            onPress={() => {
              setRefreshing(true);
              void loadOrders(false, false);
            }}
          >
            <Ionicons name="refresh" size={18} color={C.ink} />
          </Pressable>
        </View>

        {/* STATS ROW */}
        <View style={s.stats}>
          <Stat
            label="Total"
            value={stats.total}
            icon="receipt-outline"
            color={C.ink}
            tint="#ECEBE6"
          />
          <Stat
            label="New"
            value={stats.pending}
            icon="notifications-outline"
            color={C.orangeDark}
            tint={C.orangeSoft}
          />
          <Stat
            label="On Way"
            value={stats.onWay}
            icon="bicycle-outline"
            color={C.blue}
            tint={C.blueSoft}
          />
          <Stat
            label="Delivered"
            value={stats.delivered}
            icon="checkmark-circle-outline"
            color={C.green}
            tint={C.greenSoft}
          />
        </View>

        {/* SEARCH + PAYMENT ALERT PILL */}
        <View style={s.toolbar}>
          <View style={s.searchBox}>
            <Ionicons name="search-outline" size={18} color={C.muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search order #, customer, phone, area..."
              placeholderTextColor={C.subtle}
              style={s.searchInput}
            />
            {!!search && (
              <Pressable onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={18} color={C.muted} />
              </Pressable>
            )}
          </View>

          {stats.payPending > 0 && (
            <View style={s.pendingPill}>
              <Ionicons name="alert-circle" size={15} color={C.orangeDark} />
              <Text style={s.pendingText}>{stats.payPending} UPI unverified</Text>
            </View>
          )}
        </View>

        {/* STATUS FILTER PILLS */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={s.filters}
        >
          {FILTERS.map((f) => {
            const active = filter === f.key;
            const n =
              f.key === 'all'
                ? baseOrders.length
                : f.key === 'active'
                  ? baseOrders.filter((o) =>
                      ['pending', 'confirmed', 'preparing', 'out_for_delivery'].includes(
                        String(o.orderStatus),
                      ),
                    ).length
                  : baseOrders.filter((o) => o.orderStatus === f.key).length;

            return (
              <Pressable
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[s.filter, active && s.filterActive]}
              >
                <Text style={[s.filterText, active && s.filterTextActive]}>
                  {f.label}
                </Text>
                <View style={[s.filterNum, active && s.filterNumActive]}>
                  <Text
                    style={[s.filterNumText, active && s.filterNumTextActive]}
                  >
                    {n}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* QUEUE SUBHEADER */}
        <View style={s.listHeader}>
          <Text style={s.listTitle}>
            Delivery Queue ({filtered.length})
          </Text>
          <Text style={s.syncLabel}>
            {lastSynced
              ? `● Synced ${lastSynced.toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : 'Syncing...'}
          </Text>
        </View>

        {/* ORDERS LIST */}
        {loading ? (
          <View style={s.loading}>
            <ActivityIndicator size="large" color={C.orange} />
            <Text style={s.muted}>Loading live delivery orders...</Text>
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingBottom: 28 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void loadOrders(false, false);
                }}
                tintColor={C.orange}
              />
            }
          >
            {filtered.length ? (
              filtered.map(renderOrderCard)
            ) : (
              <View style={s.empty}>
                <View style={s.emptyIconBox}>
                  <Ionicons name="bicycle-outline" size={32} color={C.orangeDark} />
                </View>
                <Text style={s.emptyTitle}>No delivery orders found</Text>
                <Text style={s.muted}>
                  {search || filter !== 'all' || todayOnly
                    ? 'Try clearing active search or status filters.'
                    : 'Incoming customer delivery orders will appear here.'}
                </Text>
                {(search || filter !== 'all' || todayOnly) && (
                  <Pressable
                    style={s.clearBtn}
                    onPress={() => {
                      setSearch('');
                      setFilter('all');
                      setTodayOnly(false);
                    }}
                  >
                    <Text style={s.clearText}>Reset all filters</Text>
                  </Pressable>
                )}
              </View>
            )}
          </ScrollView>
        )}
      </View>

      {/* ORDER DETAIL BOTTOM SHEET */}
      <Modal
        visible={!!selected}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <View style={s.sheetHandle} />

            <View style={s.sheetHeader}>
              <View>
                <Text style={s.eyebrow}>ORDER & DISPATCH DETAILS</Text>
                <Text style={s.sheetTitle}>
                  #{selected ? idShort(selected._id) : ''}
                </Text>
              </View>
              <Pressable style={s.close} onPress={() => setSelected(null)}>
                <Ionicons name="close" size={20} color={C.ink} />
              </Pressable>
            </View>

            {selected && (
              <ScrollView
                contentContainerStyle={{ paddingBottom: 30 }}
                showsVerticalScrollIndicator={false}
              >
                {/* STATUS & ETA */}
                <View style={[s.rowBetween, { marginTop: 14 }]}>
                  <View>
                    <Text style={s.muted}>{dateLabel(selected.createdAt)}</Text>
                    <Text style={s.etaDetail}>{etaText(selected)}</Text>
                  </View>
                  <View
                    style={[
                      s.badge,
                      { backgroundColor: statusTheme(selected.orderStatus).bg },
                    ]}
                  >
                    <View
                      style={[
                        s.dot,
                        {
                          backgroundColor: statusTheme(selected.orderStatus).color,
                        },
                      ]}
                    />
                    <Text
                      style={[
                        s.badgeText,
                        { color: statusTheme(selected.orderStatus).color },
                      ]}
                    >
                      {statusLabel(selected.orderStatus)}
                    </Text>
                  </View>
                </View>

                {renderProgressBar(selected.orderStatus)}

                {/* CUSTOMER & QUICK CONTACT */}
                <Section title="Customer & Communication">
                  <Text style={s.customerName}>
                    {customerOf(selected).name}
                  </Text>
                  <Text style={s.detailText}>
                    {customerOf(selected).phone || 'Phone not provided'}
                  </Text>
                  {!!customerOf(selected).phone && (
                    <View style={s.buttonRow}>
                      <OutlineButton
                        icon="call-outline"
                        label="Call"
                        onPress={() => callCustomer(customerOf(selected).phone)}
                      />
                      <OutlineButton
                        icon="logo-whatsapp"
                        label="WhatsApp Status"
                        tint={C.green}
                        bg={C.greenSoft}
                        onPress={() => whatsAppCustomer(selected)}
                      />
                    </View>
                  )}
                </Section>

                {/* DELIVERY ADDRESS */}
                <Section title="Delivery Location">
                  <Text style={s.detailText}>{addressOf(selected)}</Text>
                  <OutlineButton
                    icon="map-outline"
                    label="Open Route in Google Maps"
                    tint={C.blue}
                    bg={C.blueSoft}
                    onPress={() => openMap(selected)}
                  />
                </Section>

                {/* ITEMS & BILL */}
                <Section title="Items & Billing">
                  {(selected.items || []).map((item, i) => (
                    <View
                      key={`${item.foodId || item.name}-${i}`}
                      style={s.itemRow}
                    >
                      <View style={s.foodThumb}>
                        {item.image ? (
                          <Image
                            source={{ uri: imageUrl(item.image) }}
                            style={{ width: '100%', height: '100%' }}
                          />
                        ) : (
                          <Ionicons
                            name="fast-food-outline"
                            size={19}
                            color={C.muted}
                          />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.itemName}>
                          {item.name || 'Food item'}
                        </Text>
                        <Text style={s.muted}>
                          {money(item.price)} × {item.quantity || 1}
                        </Text>
                      </View>
                      <Text style={s.itemPrice}>
                        {money(
                          Number(item.price || 0) * Number(item.quantity || 1),
                        )}
                      </Text>
                    </View>
                  ))}
                  <View style={s.separator} />
                  <Amount label="Subtotal" value={money(selected.subtotal)} />
                  <Amount
                    label="Delivery Fee"
                    value={
                      Number(selected.deliveryFee || 0) === 0
                        ? 'FREE'
                        : money(selected.deliveryFee)
                    }
                  />
                  <Amount
                    label="Grand Total"
                    value={money(selected.totalAmount)}
                    bold
                  />
                </Section>

                {/* PAYMENT VERIFICATION */}
                <Section title="Payment Verification">
                  <View style={s.rowBetween}>
                    <View>
                      <Text style={s.customerName}>
                        {(selected.paymentMethod || 'UPI').toUpperCase()}
                      </Text>
                      <Text style={s.detailText}>
                        Status: {statusLabel(selected.paymentStatus)}
                      </Text>
                      {!!selected.paymentId && (
                        <Text style={s.detailText}>
                          Ref: {selected.paymentId}
                        </Text>
                      )}
                    </View>

                    {!!selected.paymentScreenshot && (
                      <OutlineButton
                        icon="image-outline"
                        label="Receipt"
                        onPress={() => setShowPaymentImage(true)}
                      />
                    )}
                  </View>

                  {selected.paymentStatus === 'pending' && (
                    <View style={s.buttonRow}>
                      <Pressable
                        style={[s.verifyBtn, { backgroundColor: C.green }]}
                        disabled={busy === selected._id}
                        onPress={() => updatePayment(selected, 'paid')}
                      >
                        {busy === selected._id ? (
                          <ActivityIndicator color={C.white} size="small" />
                        ) : (
                          <Text style={s.verifyText}>✓ Verify Paid</Text>
                        )}
                      </Pressable>

                      <Pressable
                        style={[s.verifyBtn, { backgroundColor: C.red }]}
                        disabled={busy === selected._id}
                        onPress={() => updatePayment(selected, 'failed')}
                      >
                        <Text style={s.verifyText}>✕ Mark Failed</Text>
                      </Pressable>
                    </View>
                  )}
                </Section>

                {/* UPDATE DELIVERY STAGE */}
                <Section title="Update Order Stage">
                  <View style={s.statusGrid}>
                    {FILTERS.filter(
                      (f) => f.key !== 'all' && f.key !== 'active',
                    ).map((f) => {
                      const current = selected.orderStatus === f.key;
                      const theme = statusTheme(f.key);
                      return (
                        <Pressable
                          key={f.key}
                          disabled={current || busy === selected._id}
                          onPress={() =>
                            updateStatus(selected, f.key as Status)
                          }
                          style={[
                            s.statusOption,
                            current && {
                              borderColor: theme.color,
                              backgroundColor: theme.bg,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              s.statusOptionText,
                              current && { color: theme.color },
                            ]}
                          >
                            {current ? '✓ ' : ''}
                            {f.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={s.hint}>
                    Updating status automatically notifies the customer on their
                    app.
                  </Text>
                </Section>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* FULLSCREEN PAYMENT SCREENSHOT */}
      <Modal
        visible={showPaymentImage}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPaymentImage(false)}
      >
        <View style={s.imageBackdrop}>
          <Pressable
            style={s.imageClose}
            onPress={() => setShowPaymentImage(false)}
          >
            <Ionicons name="close" size={24} color={C.white} />
          </Pressable>
          {selected?.paymentScreenshot ? (
            <Image
              source={{ uri: imageUrl(selected.paymentScreenshot) }}
              style={s.paymentImage}
              resizeMode="contain"
            />
          ) : (
            <Text style={{ color: C.white }}>Image unavailable</Text>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Stat({
  label,
  value,
  icon,
  color,
  tint,
}: {
  label: string;
  value: number;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  tint: string;
}) {
  return (
    <View style={s.stat}>
      <View style={[s.statIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={17} color={color} />
      </View>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function OutlineButton({
  icon,
  label,
  onPress,
  tint = C.ink,
  bg = C.bg,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tint?: string;
  bg?: string;
}) {
  return (
    <Pressable
      style={[s.outlineBtn, { backgroundColor: bg, borderColor: C.border }]}
      onPress={onPress}
    >
      <Ionicons name={icon} size={16} color={tint} />
      <Text style={[s.outlineText, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

function Amount({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <View style={s.amount}>
      <Text style={[s.amountLabel, bold && s.amountBold]}>{label}</Text>
      <Text style={[s.amountValue, bold && s.amountBold]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { 
    flex: 1, 
    backgroundColor: C.bg,
    marginTop: 40
},
  page: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? 16 : 12,
    paddingHorizontal: 18,
    paddingBottom: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: '900',
    color: C.orangeDark,
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: C.ink,
    marginTop: 2,
  },
  todayToggle: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  todayToggleActive: {
    backgroundColor: C.dark,
    borderColor: C.dark,
  },
  todayToggleText: {
    fontSize: 11,
    fontWeight: '800',
    color: C.ink,
  },
  todayToggleTextActive: {
    color: C.white,
  },
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  stat: {
    flex: 1,
    backgroundColor: C.white,
    borderRadius: 16,
    padding: 11,
    borderWidth: 1,
    borderColor: C.border,
  },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '900',
    color: C.ink,
  },
  statLabel: {
    fontSize: 10,
    color: C.muted,
    fontWeight: '700',
    marginTop: 2,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    marginBottom: 11,
  },
  searchBox: {
    flex: 1,
    minWidth: 200,
    height: 45,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 13,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: C.ink,
    paddingVertical: 0,
  },
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 11,
    backgroundColor: C.orangeSoft,
    borderRadius: 12,
  },
  pendingText: {
    fontSize: 11,
    fontWeight: '800',
    color: C.orangeDark,
  },
  filters: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingBottom: 11,
  },
  filter: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 11,
    borderRadius: 11,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  filterActive: {
    backgroundColor: C.dark,
    borderColor: C.dark,
  },
  filterText: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
  },
  filterTextActive: {
    color: C.white,
  },
  filterNum: {
    minWidth: 20,
    height: 20,
    borderRadius: 7,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.bg,
  },
  filterNumActive: {
    backgroundColor: '#373833',
  },
  filterNumText: {
    fontSize: 10,
    fontWeight: '900',
    color: C.ink,
  },
  filterNumTextActive: {
    color: C.orange,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: C.ink,
  },
  syncLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: C.green,
  },
  muted: {
    fontSize: 11,
    color: C.muted,
    marginTop: 2,
  },
  card: {
    backgroundColor: C.white,
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    borderColor: C.border,
  },
  pressed: {
    opacity: 0.9,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderId: {
    fontSize: 15,
    fontWeight: '900',
    color: C.ink,
  },
  etaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.orangeSoft,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  etaText: {
    fontSize: 10,
    fontWeight: '800',
    color: C.orangeDark,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '900',
  },
  progressWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 12,
  },
  progressStep: {
    flex: 1,
  },
  progressTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D6D5CE',
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressLine: {
    flex: 1,
    height: 2,
    backgroundColor: '#E5E4DE',
  },
  progressLabel: {
    fontSize: 9,
    color: C.muted,
    marginTop: 4,
    fontWeight: '600',
  },
  separator: {
    height: 1,
    backgroundColor: C.border,
    marginVertical: 12,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: C.dark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: C.white,
    fontSize: 15,
    fontWeight: '900',
  },
  customerName: {
    fontSize: 14,
    fontWeight: '800',
    color: C.ink,
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  iconCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: C.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  address: {
    fontSize: 12,
    lineHeight: 17,
    color: C.ink,
    fontWeight: '600',
  },
  itemsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 11,
    padding: 10,
    borderRadius: 12,
    backgroundColor: C.bg,
  },
  itemsText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: C.ink,
    fontWeight: '700',
  },
  countPill: {
    backgroundColor: C.white,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
  },
  countPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: C.muted,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  total: {
    fontSize: 19,
    fontWeight: '900',
    color: C.ink,
  },
  payBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  payBadgeText: {
    fontSize: 9,
    fontWeight: '900',
  },
  primaryBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: C.dark,
  },
  primaryText: {
    fontSize: 12,
    fontWeight: '900',
    color: C.white,
  },
  closedBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  closedText: {
    fontSize: 11,
    fontWeight: '900',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.white,
    borderRadius: 20,
    padding: 36,
    borderWidth: 1,
    borderColor: C.border,
  },
  emptyIconBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: C.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: C.ink,
  },
  clearBtn: {
    marginTop: 14,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: C.dark,
  },
  clearText: {
    fontSize: 11,
    fontWeight: '900',
    color: C.white,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(20, 21, 19, 0.55)',
  },
  sheet: {
    maxHeight: '92%',
    backgroundColor: C.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DEDCD5',
    alignSelf: 'center',
    marginBottom: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 13,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  sheetTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: C.ink,
    marginTop: 2,
  },
  close: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  etaDetail: {
    fontSize: 12,
    fontWeight: '800',
    color: C.orangeDark,
    marginTop: 3,
  },
  section: {
    paddingTop: 16,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: C.ink,
    marginBottom: 8,
  },
  detailText: {
    fontSize: 13,
    lineHeight: 19,
    color: C.muted,
    marginTop: 3,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  outlineText: {
    fontSize: 12,
    fontWeight: '800',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  foodThumb: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  itemName: {
    fontSize: 13,
    fontWeight: '800',
    color: C.ink,
  },
  itemPrice: {
    fontSize: 13,
    fontWeight: '900',
    color: C.ink,
  },
  amount: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  amountLabel: {
    fontSize: 12,
    color: C.muted,
  },
  amountValue: {
    fontSize: 12,
    fontWeight: '700',
    color: C.ink,
  },
  amountBold: {
    fontSize: 15,
    fontWeight: '900',
    color: C.ink,
  },
  verifyBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  verifyText: {
    color: C.white,
    fontSize: 12,
    fontWeight: '900',
  },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusOption: {
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    backgroundColor: C.bg,
  },
  statusOptionText: {
    fontSize: 11,
    fontWeight: '800',
    color: C.ink,
  },
  hint: {
    fontSize: 11,
    lineHeight: 16,
    color: C.muted,
    marginTop: 9,
  },
  imageBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 16, 15, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  imageClose: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 40 : 54,
    right: 20,
    zIndex: 2,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentImage: {
    width: '100%',
    height: '80%',
  },
});