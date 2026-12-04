import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAudioPlayer } from 'expo-audio';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
    Alert,
    SafeAreaView,
    ScrollView,
    StatusBar,
    StyleSheet,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';

import { API_BASE_URL } from '../services/api';
import { useAuthStore } from '../store/auth';

const STORAGE_KEYS = {
    RING_SOUND: '@eatwell_admin_ring_sound',
    AUTO_REFRESH: '@eatwell_admin_auto_refresh',
    AUTO_EXPAND_DETAILS: '@eatwell_admin_auto_expand_details',
};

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
    blue: '#4169A1',
    blueSoft: '#EAF0FF',
    red: '#D94B4B',
    redSoft: '#FCEAEA',
    border: '#ECEBE6',
    dark: '#242522',
};

export default function SettingsScreen() {
    const router = useRouter();
    const user = useAuthStore(s => s.user);
    const logout = useAuthStore(s => s.logout);

    const [ringSoundEnabled, setRingSoundEnabled] = useState(true);
    const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
    const [autoExpandDetails, setAutoExpandDetails] = useState(false);
    const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);

    const previewPlayer = useAudioPlayer(
        require('../../assets/new-order.wav'),
    );

    useEffect(() => {
        previewPlayer.loop = false;
    }, [previewPlayer]);

    useEffect(() => {
        const loadPreferences = async () => {
            try {
                const [ringVal, refreshVal, expandVal] = await Promise.all([
                    AsyncStorage.getItem(STORAGE_KEYS.RING_SOUND),
                    AsyncStorage.getItem(STORAGE_KEYS.AUTO_REFRESH),
                    AsyncStorage.getItem(STORAGE_KEYS.AUTO_EXPAND_DETAILS),
                ]);

                if (ringVal !== null) setRingSoundEnabled(ringVal === 'true');
                if (refreshVal !== null) setAutoRefreshEnabled(refreshVal === 'true');
                if (expandVal !== null) setAutoExpandDetails(expandVal === 'true');
            } catch (err) {
                console.error('Failed to load admin settings:', err);
            }
        };

        void loadPreferences();

        return () => {
            try {
                previewPlayer.pause();
                previewPlayer.seekTo(0);
            } catch {
                // ignore cleanup error
            }
        };
    }, [previewPlayer]);

    const togglePreference = async (
        key: string,
        nextValue: boolean,
        setter: (v: boolean) => void,
    ) => {
        setter(nextValue);
        try {
            await AsyncStorage.setItem(key, String(nextValue));
        } catch (err) {
            console.error('Failed to save preference:', err);
        }
    };

    const handleTogglePreviewSound = () => {
        try {
            if (isPreviewPlaying) {
                previewPlayer.pause();
                previewPlayer.seekTo(0);
                setIsPreviewPlaying(false);
            } else {
                previewPlayer.seekTo(0);
                previewPlayer.play();
                setIsPreviewPlaying(true);
                setTimeout(() => {
                    try {
                        previewPlayer.pause();
                        previewPlayer.seekTo(0);
                    } catch {
                        // ignore
                    }
                    setIsPreviewPlaying(false);
                }, 3000);
            }
        } catch (err) {
            console.error('Preview sound error:', err);
            setIsPreviewPlaying(false);
        }
    };

    const handleLogout = () => {
        Alert.alert(
            'Log out of EatWell Admin?',
            'Live order alerts and dashboard sync will stop until you sign in again.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Log out',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            setLoggingOut(true);
                            try {
                                previewPlayer.pause();
                            } catch {
                                // ignore
                            }
                            await logout();
                            router.replace('/login');
                        } finally {
                            setLoggingOut(false);
                        }
                    },
                },
            ],
        );
    };

    const adminUser = user as { name?: string; phone?: string } | null;
    const displayName = adminUser?.name || 'EatWell Admin';
    const displayPhone = adminUser?.phone || 'Verified Store Account';
    const avatarLetter = (displayName.trim()[0] || 'E').toUpperCase();

    return (
        <SafeAreaView style={s.container}>
            <StatusBar barStyle="dark-content" />

            {/* TOP BAR */}
            <View style={s.topBar}>
                <TouchableOpacity
                    style={s.backBtn}
                    activeOpacity={0.8}
                    onPress={() => router.back()}
                >
                    <Ionicons name="arrow-back" size={20} color={C.ink} />
                </TouchableOpacity>

                <View style={{ flex: 1 }}>
                    <Text style={s.topEyebrow}>PREFERENCES & SYSTEM</Text>
                    <Text style={s.topTitle}>Settings</Text>
                </View>

                <View style={s.versionChip}>
                    <Text style={s.versionChipText}>v2.0</Text>
                </View>
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={s.scrollContent}
            >
                {/* PROFILE HERO CARD */}
                <View style={s.profileCard}>
                    <View style={s.profileAvatar}>
                        <Text style={s.profileAvatarText}>{avatarLetter}</Text>
                    </View>

                    <View style={{ flex: 1 }}>
                        <View style={s.roleBadge}>
                            <View style={s.roleDot} />
                            <Text style={s.roleText}>ADMIN CONSOLE</Text>
                        </View>
                        <Text style={s.profileName}>{displayName}</Text>
                        <Text style={s.profileSub}>{displayPhone}</Text>
                    </View>
                </View>

                {/* ORDER ALERTS & SYNC */}
                <Text style={s.sectionLabel}>ORDER ALERTS & SYNC</Text>
                <View style={s.card}>
                    <View style={s.settingRow}>
                        <View style={[s.iconBox, { backgroundColor: C.orangeSoft }]}>
                            <Ionicons name="notifications" size={18} color={C.orangeDark} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.rowTitle}>Incoming Order Ringtone</Text>
                            <Text style={s.rowSub}>
                                Play alert chime when a new online order arrives
                            </Text>
                        </View>
                        <Switch
                            value={ringSoundEnabled}
                            onValueChange={v =>
                                void togglePreference(STORAGE_KEYS.RING_SOUND, v, setRingSoundEnabled)
                            }
                            trackColor={{ false: '#D8D7D0', true: C.orange }}
                            thumbColor={C.white}
                        />
                    </View>

                    <View style={s.divider} />

                    <View style={s.settingRow}>
                        <View style={[s.iconBox, { backgroundColor: C.greenSoft }]}>
                            <Ionicons name="sync" size={18} color={C.green} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.rowTitle}>Auto-Refresh Orders (15s)</Text>
                            <Text style={s.rowSub}>
                                Automatically poll live orders on Dashboard
                            </Text>
                        </View>
                        <Switch
                            value={autoRefreshEnabled}
                            onValueChange={v =>
                                void togglePreference(
                                    STORAGE_KEYS.AUTO_REFRESH,
                                    v,
                                    setAutoRefreshEnabled,
                                )
                            }
                            trackColor={{ false: '#D8D7D0', true: C.green }}
                            thumbColor={C.white}
                        />
                    </View>

                    <View style={s.divider} />

                    <View style={s.settingRow}>
                        <View style={[s.iconBox, { backgroundColor: C.blueSoft }]}>
                            <Ionicons name="receipt-outline" size={18} color={C.blue} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.rowTitle}>Auto-Expand Order Popup</Text>
                            <Text style={s.rowSub}>
                                Show customer address, items & screenshot immediately
                            </Text>
                        </View>
                        <Switch
                            value={autoExpandDetails}
                            onValueChange={v =>
                                void togglePreference(
                                    STORAGE_KEYS.AUTO_EXPAND_DETAILS,
                                    v,
                                    setAutoExpandDetails,
                                )
                            }
                            trackColor={{ false: '#D8D7D0', true: C.blue }}
                            thumbColor={C.white}
                        />
                    </View>

                    <TouchableOpacity
                        style={s.previewBtn}
                        activeOpacity={0.85}
                        onPress={handleTogglePreviewSound}
                    >
                        <Ionicons
                            name={isPreviewPlaying ? 'stop-circle' : 'volume-high'}
                            size={18}
                            color={C.ink}
                        />
                        <Text style={s.previewBtnText}>
                            {isPreviewPlaying ? 'Stop Ringtone Preview' : 'Test Ringtone Sound'}
                        </Text>
                    </TouchableOpacity>
                </View>

                {/* QUICK NAVIGATION */}
                <Text style={s.sectionLabel}>WORKSPACE SHORTCUTS</Text>
                <View style={s.card}>
                    <TouchableOpacity
                        style={s.navRow}
                        activeOpacity={0.75}
                        onPress={() => router.push('/orders' as any)}
                    >
                        <View style={[s.iconBox, { backgroundColor: C.orangeSoft }]}>
                            <Ionicons name="bag-handle-outline" size={18} color={C.orangeDark} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.rowTitle}>Manage Online Orders</Text>
                            <Text style={s.rowSub}>Confirm, prepare, dispatch & verify UPI payments</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={C.muted} />
                    </TouchableOpacity>

                    <View style={s.divider} />

                    <TouchableOpacity
                        style={s.navRow}
                        activeOpacity={0.75}
                        onPress={() => router.push('/pos' as any)}
                    >
                        <View style={[s.iconBox, { backgroundColor: C.greenSoft }]}>
                            <Ionicons name="calculator-outline" size={18} color={C.green} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.rowTitle}>Counter POS Billing</Text>
                            <Text style={s.rowSub}>Create walk-in & dine-in digital bills</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={C.muted} />
                    </TouchableOpacity>

                    <View style={s.divider} />

                    <TouchableOpacity
                        style={s.navRow}
                        activeOpacity={0.75}
                        onPress={() => router.push('/analytics' as any)}
                    >
                        <View style={[s.iconBox, { backgroundColor: C.blueSoft }]}>
                            <Ionicons name="bar-chart-outline" size={18} color={C.blue} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.rowTitle}>Revenue & Analytics</Text>
                            <Text style={s.rowSub}>Track daily sales across online & POS</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={C.muted} />
                    </TouchableOpacity>
                </View>

                {/* CONNECTION & SERVER INFO */}
                <Text style={s.sectionLabel}>SERVER & ENVIRONMENT</Text>
                <View style={s.card}>
                    <View style={s.metaRow}>
                        <Text style={s.metaKey}>API Endpoint</Text>
                        <Text style={s.metaVal} numberOfLines={1}>
                            {API_BASE_URL}
                        </Text>
                    </View>
                    <View style={s.divider} />
                    <View style={s.metaRow}>
                        <Text style={s.metaKey}>Push Channel</Text>
                        <Text style={s.metaVal}>new-orders-v2</Text>
                    </View>
                </View>

                {/* LOGOUT BUTTON */}
                <TouchableOpacity
                    style={[s.logoutBtn, loggingOut && { opacity: 0.6 }]}
                    activeOpacity={0.85}
                    disabled={loggingOut}
                    onPress={handleLogout}
                >
                    <Ionicons name="log-out-outline" size={18} color={C.red} />
                    <Text style={s.logoutText}>
                        {loggingOut ? 'Logging out...' : 'Log out'}
                    </Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
}

const s = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: C.bg,
        marginTop: 42,
    },
    topBar: {
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    backBtn: {
        width: 42,
        height: 42,
        borderRadius: 14,
        backgroundColor: C.white,
        borderWidth: 1,
        borderColor: C.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    topEyebrow: {
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 1.4,
        color: C.orangeDark,
    },
    topTitle: {
        fontSize: 24,
        fontWeight: '900',
        color: C.ink,
        marginTop: 2,
    },
    versionChip: {
        backgroundColor: C.dark,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 10,
    },
    versionChipText: {
        color: C.white,
        fontSize: 10,
        fontWeight: '800',
    },
    scrollContent: {
        paddingHorizontal: 20,
        paddingBottom: 40,
    },
    profileCard: {
        backgroundColor: C.dark,
        borderRadius: 22,
        padding: 18,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        marginTop: 4,
    },
    profileAvatar: {
        width: 54,
        height: 54,
        borderRadius: 18,
        backgroundColor: C.orange,
        alignItems: 'center',
        justifyContent: 'center',
    },
    profileAvatarText: {
        color: C.ink,
        fontSize: 24,
        fontWeight: '900',
    },
    roleBadge: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#32342F',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
    },
    roleDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#64D49B',
    },
    roleText: {
        color: '#FFC45A',
        fontSize: 8,
        fontWeight: '900',
        letterSpacing: 1,
    },
    profileName: {
        color: C.white,
        fontSize: 18,
        fontWeight: '900',
        marginTop: 6,
    },
    profileSub: {
        color: '#BDBEB7',
        fontSize: 11,
        marginTop: 2,
    },
    sectionLabel: {
        marginTop: 22,
        marginBottom: 10,
        fontSize: 10,
        fontWeight: '900',
        letterSpacing: 1.2,
        color: C.muted,
    },
    card: {
        backgroundColor: C.white,
        borderRadius: 20,
        padding: 14,
        borderWidth: 1,
        borderColor: C.border,
    },
    settingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 4,
    },
    navRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 4,
    },
    iconBox: {
        width: 38,
        height: 38,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: C.ink,
    },
    rowSub: {
        fontSize: 10,
        color: C.muted,
        marginTop: 2,
        lineHeight: 14,
    },
    divider: {
        height: 1,
        backgroundColor: C.border,
        marginVertical: 11,
    },
    previewBtn: {
        marginTop: 14,
        backgroundColor: C.orangeSoft,
        borderWidth: 1,
        borderColor: '#FDE3A7',
        borderRadius: 13,
        paddingVertical: 11,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    previewBtnText: {
        color: C.ink,
        fontSize: 12,
        fontWeight: '800',
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingVertical: 2,
    },
    metaKey: {
        fontSize: 11,
        fontWeight: '700',
        color: C.muted,
    },
    metaVal: {
        flex: 1,
        textAlign: 'right',
        fontSize: 11,
        fontWeight: '800',
        color: C.ink,
    },
    logoutBtn: {
        marginTop: 22,
        backgroundColor: C.redSoft,
        borderWidth: 1,
        borderColor: '#F2C6C6',
        borderRadius: 15,
        paddingVertical: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    logoutText: {
        color: C.red,
        fontSize: 13,
        fontWeight: '900',
    },
});