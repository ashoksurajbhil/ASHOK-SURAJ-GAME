import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Crown,
  LayoutDashboard,
  Sliders,
  Users,
  Wallet,
  Settings,
  ArrowLeft,
  LogOut,
  Search,
  Lock,
  Shuffle,
  CheckCircle2,
  XCircle,
  Ban,
  Check,
  Plus,
  Minus,
  Save,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  ImagePlus,
  Trash2,
  Headphones,
  Send,
  ChevronRight,
  QrCode,
} from 'lucide-react';
import {
  ForcedResultsMap,
  GameModeId,
  PaymentRequest,
  PeriodPresetsMap,
  SiteConfig,
  SupportMessage,
  UserAccount,
  UserBet,
} from '../types/game';
import {
  formatINR,
  formatTimeMMSS,
  GAME_MODES,
  getColorsForNumber,
  getNextPeriodInfo,
  getPeriodInfoForTime,
  getSizeForNumber,
  getStartOfIstDayMs,
  MODE_MAP,
} from '../utils/gameLogic';
import { NumberBall } from './NumberBall';
import { DEFAULT_WEBSITE_URL, useWebsiteQrCode } from './WebsiteQrModal';
import {
  isConfiguredAdminMobile,
  sanitizeSafeQrImageUrl,
  sanitizeSupportTelegramUrl,
  sanitizeSupportWhatsapp,
  sanitizeWebsiteUrl,
} from '../utils/security';

type AdminTab = 'overview' | 'control' | 'users' | 'requests' | 'support' | 'settings';

interface AdminPanelProps {
  currentAdminId: string;
  nowMs: number;
  users: UserAccount[];
  allBets: UserBet[];
  paymentRequests: PaymentRequest[];
  supportMessages: SupportMessage[];
  siteConfig: SiteConfig;
  forcedResults: ForcedResultsMap;
  periodPresets: PeriodPresetsMap;
  onExitToPlayer: () => void;
  onLogout: () => void;
  onSetPeriodPreset: (params: {
    mode: GameModeId;
    periodId: string;
    number: number | null;
    isCurrentPeriod: boolean;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onAdjustUserBalance: (
    userId: string,
    delta: number
  ) => Promise<{ ok: boolean; error?: string } | void> | void;
  onToggleBlockUser: (userId: string) => void;
  onProcessRequest: (
    requestId: string,
    action: 'approve' | 'reject'
  ) => Promise<void> | void;
  onSaveSiteConfig: (
    config: SiteConfig
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onChangeAdminPassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onAdminReplySupport: (params: {
    userMobile: string;
    userUid: string;
    userNickname: string;
    text: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onMarkSupportThreadRead: (userMobile: string) => void;
}

const NUMBERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const QUICK_ADJUST = [100, 500, 1000, 5000];
const MAX_QR_DIMENSION = 300;
const MAX_QR_FILE_BYTES = 15 * 1024 * 1024;

function compressQrImageToBase64Jpeg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type || !file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    if (file.size > MAX_QR_FILE_BYTES) {
      reject(new Error('Image is too large. Please choose a photo under 15 MB.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          throw new Error('Could not read image dimensions.');
        }

        const scale = Math.min(1, MAX_QR_DIMENSION / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Image processing is not supported in this browser.');
        }

        // Fill white background so transparent PNG QR codes stay crisp & scannable as JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 95_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        }

        const safeUrl = sanitizeSafeQrImageUrl(dataUrl);
        if (!safeUrl) {
          throw new Error('Could not compress QR image safely. Please try another photo.');
        }
        resolve(safeUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to process QR image.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not load the selected photo. Please try another image.'));
    };
    img.src = objectUrl;
  });
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  currentAdminId,
  nowMs,
  users,
  allBets,
  paymentRequests,
  supportMessages,
  siteConfig,
  forcedResults,
  periodPresets,
  onExitToPlayer,
  onLogout,
  onSetPeriodPreset,
  onAdjustUserBalance,
  onToggleBlockUser,
  onProcessRequest,
  onSaveSiteConfig,
  onChangeAdminPassword,
  onAdminReplySupport,
  onMarkSupportThreadRead,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [controlMode, setControlMode] = useState<GameModeId>('1m');
  const [targetSlot, setTargetSlot] = useState<'current' | 'next'>('current');
  const [draftNumber, setDraftNumber] = useState<number | null>(null);
  const [savingPreset, setSavingPreset] = useState<boolean>(false);
  const [presetFeedback, setPresetFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Users tab state
  const [userQuery, setUserQuery] = useState('');
  const [adjustTarget, setAdjustTarget] = useState<{
    userId: string;
    mode: 'add' | 'deduct';
  } | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('500');
  const [adjustingBalance, setAdjustingBalance] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  // Requests tab state
  const [requestFilter, setRequestFilter] = useState<'pending' | 'processed'>('pending');
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const processingReqLockRef = useRef<boolean>(false);

  const handleRequestAction = async (
    requestId: string,
    action: 'approve' | 'reject'
  ) => {
    if (processingReqLockRef.current || processingReqId) return;
    processingReqLockRef.current = true;
    setProcessingReqId(requestId);
    try {
      await onProcessRequest(requestId, action);
    } finally {
      processingReqLockRef.current = false;
      setProcessingReqId(null);
    }
  };

  // Support tab state
  const [selectedSupportMobile, setSelectedSupportMobile] = useState<string | null>(null);
  const [supportSearch, setSupportSearch] = useState('');
  const [supportReplyDraft, setSupportReplyDraft] = useState('');
  const [sendingSupportReply, setSendingSupportReply] = useState(false);
  const [supportReplyError, setSupportReplyError] = useState<string | null>(null);
  const supportChatEndRef = useRef<HTMLDivElement | null>(null);

  // Settings tab state (synced cleanly if siteConfig resets or changes)
  const [draftSiteName, setDraftSiteName] = useState(siteConfig.siteName);
  const [draftAnnouncement, setDraftAnnouncement] = useState(siteConfig.announcement);
  const [draftWelcomeBonus, setDraftWelcomeBonus] = useState(String(siteConfig.welcomeBonus));
  const [draftUpiId, setDraftUpiId] = useState(siteConfig.upiId);
  const [draftUpiName, setDraftUpiName] = useState(siteConfig.upiName);
  const [draftUpiQrUrl, setDraftUpiQrUrl] = useState(
    siteConfig.qrUrl ?? siteConfig.upiQrUrl ?? ''
  );
  const [draftSupportWhatsapp, setDraftSupportWhatsapp] = useState(
    siteConfig.supportWhatsapp ?? '9571157445'
  );
  const [draftSupportTelegram, setDraftSupportTelegram] = useState(
    siteConfig.supportTelegram ?? ''
  );
  const [draftWebsiteUrl, setDraftWebsiteUrl] = useState(
    siteConfig.websiteUrl || DEFAULT_WEBSITE_URL
  );
  const [draftWebsiteQrUrl, setDraftWebsiteQrUrl] = useState(
    siteConfig.websiteQrUrl ?? ''
  );
  const [uploadingQr, setUploadingQr] = useState(false);
  const [uploadingWebsiteQr, setUploadingWebsiteQr] = useState(false);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);
  const websiteQrFileInputRef = useRef<HTMLInputElement | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const {
    resolvedUrl: previewWebsiteUrl,
    qrImageSrc: previewWebsiteQrSrc,
    isCustomQr: previewWebsiteIsCustom,
    handleCustomImageError: handlePreviewWebsiteQrError,
  } = useWebsiteQrCode(draftWebsiteUrl, draftWebsiteQrUrl);

  // Change Admin Password form state
  const [currentAdminPass, setCurrentAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmAdminPass, setConfirmAdminPass] = useState('');
  const [showPassFields, setShowPassFields] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passSuccess, setPassSuccess] = useState<string | null>(null);
  const [changingPass, setChangingPass] = useState(false);

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changingPass) return;
    setPassError(null);
    setPassSuccess(null);

    if (!currentAdminPass) {
      setPassError('Please enter your current admin password.');
      return;
    }
    if (newAdminPass.length < 8) {
      setPassError('New admin password must be at least 8 characters long.');
      return;
    }
    if (newAdminPass !== confirmAdminPass) {
      setPassError('New passwords do not match.');
      return;
    }

    setChangingPass(true);
    try {
      const res = await onChangeAdminPassword({
        currentPassword: currentAdminPass,
        newPassword: newAdminPass,
      });
      if (!res.ok) {
        setPassError(res.error || 'Could not update password.');
      } else {
        setPassSuccess('Admin password updated and encrypted with SHA-256!');
        setCurrentAdminPass('');
        setNewAdminPass('');
        setConfirmAdminPass('');
      }
    } finally {
      setChangingPass(false);
    }
  };

  useEffect(() => {
    setDraftSiteName(siteConfig.siteName);
    setDraftAnnouncement(siteConfig.announcement);
    setDraftWelcomeBonus(String(siteConfig.welcomeBonus));
    setDraftUpiId(siteConfig.upiId);
    setDraftUpiName(siteConfig.upiName);
    setDraftUpiQrUrl(siteConfig.qrUrl ?? siteConfig.upiQrUrl ?? '');
    setDraftSupportWhatsapp(siteConfig.supportWhatsapp ?? '');
    setDraftSupportTelegram(siteConfig.supportTelegram ?? '');
    setDraftWebsiteUrl(siteConfig.websiteUrl || DEFAULT_WEBSITE_URL);
    setDraftWebsiteQrUrl(siteConfig.websiteQrUrl ?? '');
  }, [siteConfig]);

  // Period info for controlMode (Current + Next)
  const controlPeriodInfo = useMemo(
    () => getPeriodInfoForTime(controlMode, nowMs),
    [controlMode, nowMs]
  );
  const nextPeriodInfo = useMemo(
    () => getNextPeriodInfo(controlMode, nowMs),
    [controlMode, nowMs]
  );
  const { m1, m2, s1, s2 } = formatTimeMMSS(controlPeriodInfo.timeLeft);

  // Overview stats strictly aligned to IST midnight (UTC+5:30)
  const startOfToday = useMemo(() => getStartOfIstDayMs(nowMs), [nowMs]);

  const betsToday = useMemo(
    () => allBets.filter((b) => b.createdAt >= startOfToday),
    [allBets, startOfToday]
  );
  const betsTodayVolume = useMemo(
    () => betsToday.reduce((sum, b) => sum + b.totalAmount, 0),
    [betsToday]
  );

  const pendingDeposits = useMemo(
    () => paymentRequests.filter((r) => r.status === 'pending' && r.type === 'deposit'),
    [paymentRequests]
  );
  const pendingWithdraws = useMemo(
    () => paymentRequests.filter((r) => r.status === 'pending' && r.type === 'withdraw'),
    [paymentRequests]
  );
  const totalPendingRequests = pendingDeposits.length + pendingWithdraws.length;

  // Live bet volume for current period of controlMode
  const livePeriodVolume = useMemo(() => {
    const relevant = allBets.filter(
      (b) =>
        b.mode === controlMode &&
        b.period === controlPeriodInfo.period &&
        b.status === 'pending'
    );
    const vol = {
      green: 0,
      violet: 0,
      red: 0,
      big: 0,
      small: 0,
      numbers: Array(10).fill(0) as number[],
      total: 0,
    };
    for (const b of relevant) {
      vol.total += b.totalAmount;
      if (b.selection.category === 'color') {
        if (b.selection.value === 'green') vol.green += b.totalAmount;
        if (b.selection.value === 'violet') vol.violet += b.totalAmount;
        if (b.selection.value === 'red') vol.red += b.totalAmount;
      } else if (b.selection.category === 'size') {
        if (b.selection.value === 'big') vol.big += b.totalAmount;
        if (b.selection.value === 'small') vol.small += b.totalAmount;
      } else if (b.selection.category === 'number') {
        const idx = Number(b.selection.value);
        if (idx >= 0 && idx <= 9) vol.numbers[idx] += b.totalAmount;
      }
    }
    return vol;
  }, [allBets, controlMode, controlPeriodInfo.period]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.uid.toLowerCase().includes(q) ||
        u.mobile.includes(q) ||
        u.nickname.toLowerCase().includes(q)
    );
  }, [users, userQuery]);

  const displayedRequests = useMemo(() => {
    if (requestFilter === 'pending') {
      return paymentRequests.filter((r) => r.status === 'pending');
    }
    return paymentRequests.filter((r) => r.status !== 'pending');
  }, [paymentRequests, requestFilter]);

  // Support conversation threads grouped by userMobile
  const supportThreads = useMemo(() => {
    const map = new Map<
      string,
      {
        userMobile: string;
        userUid: string;
        userNickname: string;
        messages: SupportMessage[];
        unreadCount: number;
        lastMessage: SupportMessage;
      }
    >();

    for (const msg of supportMessages) {
      if (!msg.userMobile) continue;
      const existing = map.get(msg.userMobile);
      const isUnread = msg.sender === 'user' && !msg.readByAdmin;
      if (!existing) {
        map.set(msg.userMobile, {
          userMobile: msg.userMobile,
          userUid: msg.userUid,
          userNickname: msg.userNickname,
          messages: [msg],
          unreadCount: isUnread ? 1 : 0,
          lastMessage: msg,
        });
      } else {
        existing.messages.push(msg);
        if (isUnread) existing.unreadCount += 1;
        if (msg.createdAt >= existing.lastMessage.createdAt) {
          existing.lastMessage = msg;
          if (msg.sender === 'user' && msg.userNickname) {
            existing.userNickname = msg.userNickname;
          }
          if (msg.userUid) existing.userUid = msg.userUid;
        }
      }
    }

    return Array.from(map.values())
      .map((thread) => {
        thread.messages.sort((a, b) => a.createdAt - b.createdAt);
        const matchedUser = users.find((u) => u.mobile === thread.userMobile);
        return {
          ...thread,
          userNickname: matchedUser?.nickname || thread.userNickname,
          userUid: matchedUser?.uid || thread.userUid,
          balance: matchedUser?.balance ?? 0,
          hasUserProfile: Boolean(matchedUser),
        };
      })
      .sort((a, b) => b.lastMessage.createdAt - a.lastMessage.createdAt);
  }, [supportMessages, users]);

  const totalUnreadSupportCount = useMemo(
    () => supportMessages.filter((m) => m.sender === 'user' && !m.readByAdmin).length,
    [supportMessages]
  );

  const filteredSupportThreads = useMemo(() => {
    const q = supportSearch.trim().toLowerCase();
    if (!q) return supportThreads;
    return supportThreads.filter(
      (th) =>
        th.userMobile.includes(q) ||
        th.userUid.toLowerCase().includes(q) ||
        th.userNickname.toLowerCase().includes(q) ||
        th.lastMessage.text.toLowerCase().includes(q)
    );
  }, [supportThreads, supportSearch]);

  const activeSupportThread = useMemo(
    () =>
      selectedSupportMobile
        ? supportThreads.find((th) => th.userMobile === selectedSupportMobile) ?? null
        : null,
    [supportThreads, selectedSupportMobile]
  );

  useEffect(() => {
    if (activeTab !== 'support' || !selectedSupportMobile) return;
    if (activeSupportThread && activeSupportThread.unreadCount > 0) {
      onMarkSupportThreadRead(selectedSupportMobile);
    }
  }, [
    activeTab,
    selectedSupportMobile,
    activeSupportThread?.unreadCount,
    onMarkSupportThreadRead,
  ]);

  useEffect(() => {
    if (activeTab !== 'support' || !selectedSupportMobile) return;
    const id = window.setTimeout(() => {
      supportChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [activeTab, selectedSupportMobile, activeSupportThread?.messages.length]);

  const handleSendAdminSupportReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSupportThread || sendingSupportReply) return;
    const text = supportReplyDraft.trim();
    if (!text) return;

    setSendingSupportReply(true);
    setSupportReplyError(null);
    try {
      const res = await onAdminReplySupport({
        userMobile: activeSupportThread.userMobile,
        userUid: activeSupportThread.userUid,
        userNickname: activeSupportThread.userNickname,
        text,
      });
      if (res.ok) {
        setSupportReplyDraft('');
      } else {
        setSupportReplyError(res.error || 'Could not send reply. Please retry.');
      }
    } finally {
      setSendingSupportReply(false);
    }
  };

  const modePresets = periodPresets[controlMode] ?? {};
  const currentPeriodLocked: number | null =
    typeof modePresets[controlPeriodInfo.period] === 'number'
      ? modePresets[controlPeriodInfo.period]
      : forcedResults[controlMode];
  const nextPeriodLocked: number | null =
    typeof modePresets[nextPeriodInfo.period] === 'number'
      ? modePresets[nextPeriodInfo.period]
      : null;

  const targetPeriodId =
    targetSlot === 'current' ? controlPeriodInfo.period : nextPeriodInfo.period;
  const activeTargetLocked =
    targetSlot === 'current' ? currentPeriodLocked : nextPeriodLocked;
  const lockedNumber = currentPeriodLocked;

  // Keep draftNumber synced when switching mode or target slot (Current / Next)
  useEffect(() => {
    setDraftNumber(activeTargetLocked);
    setPresetFeedback((prev) => (prev?.type === 'error' ? null : prev));
  }, [controlMode, targetSlot, targetPeriodId]);

  const upcomingModeLocks = useMemo(() => {
    const entries: Array<{ period: string; number: number; label: string }> = [];
    const seen = new Set<string>();
    if (currentPeriodLocked !== null) {
      entries.push({
        period: controlPeriodInfo.period,
        number: currentPeriodLocked,
        label: 'Current',
      });
      seen.add(controlPeriodInfo.period);
    }
    if (nextPeriodLocked !== null) {
      entries.push({
        period: nextPeriodInfo.period,
        number: nextPeriodLocked,
        label: 'Next',
      });
      seen.add(nextPeriodInfo.period);
    }
    for (const [p, n] of Object.entries(modePresets)) {
      if (!seen.has(p) && p >= controlPeriodInfo.period) {
        entries.push({ period: p, number: n, label: 'Scheduled' });
      }
    }
    return entries.sort((a, b) => a.period.localeCompare(b.period));
  }, [
    modePresets,
    currentPeriodLocked,
    nextPeriodLocked,
    controlPeriodInfo.period,
    nextPeriodInfo.period,
  ]);

  const handleLockTargetPeriod = async () => {
    if (draftNumber === null || savingPreset) return;
    setSavingPreset(true);
    setPresetFeedback(null);
    try {
      const res = await onSetPeriodPreset({
        mode: controlMode,
        periodId: targetPeriodId,
        number: draftNumber,
        isCurrentPeriod: targetSlot === 'current',
      });
      if (res.ok) {
        setPresetFeedback({
          type: 'success',
          text: `Locked #${draftNumber} for Period ${targetPeriodId} (${getColorsForNumber(
            draftNumber
          ).join(' + ')} · ${getSizeForNumber(draftNumber).toUpperCase()})`,
        });
      } else {
        setPresetFeedback({
          type: 'error',
          text:
            res.error ||
            'Could not save result lock to Firestore. Please check your connection and try again.',
        });
      }
    } finally {
      setSavingPreset(false);
    }
  };

  const handleClearPeriodLock = async (periodId: string, isCurrent: boolean) => {
    if (savingPreset) return;
    setSavingPreset(true);
    setPresetFeedback(null);
    try {
      const res = await onSetPeriodPreset({
        mode: controlMode,
        periodId,
        number: null,
        isCurrentPeriod: isCurrent,
      });
      if (res.ok) {
        if (periodId === targetPeriodId) {
          setDraftNumber(null);
        }
        setPresetFeedback({
          type: 'success',
          text: `Cleared lock for Period ${periodId}. Mode returned to Auto.`,
        });
      } else {
        setPresetFeedback({
          type: 'error',
          text: res.error || 'Could not clear lock in Firestore. Please retry.',
        });
      }
    } finally {
      setSavingPreset(false);
    }
  };

  const handleConfirmAdjust = async (userId: string, mode: 'add' | 'deduct') => {
    if (adjustingBalance) return;
    const raw = Number(adjustAmount);
    if (!Number.isFinite(raw) || raw <= 0) {
      setAdjustError('Please enter a valid amount greater than ₹0.');
      return;
    }
    const amt = Math.round((raw + Number.EPSILON) * 100) / 100;
    setAdjustingBalance(true);
    setAdjustError(null);
    try {
      const res = await onAdjustUserBalance(userId, mode === 'add' ? amt : -amt);
      if (res && !res.ok) {
        setAdjustError(res.error || 'Could not adjust user balance. Please retry.');
      } else {
        setAdjustTarget(null);
        setAdjustError(null);
      }
    } finally {
      setAdjustingBalance(false);
    }
  };

  const buildNormalizedDraftConfig = (overrides?: {
    qrOverride?: string;
    websiteQrOverride?: string;
  }): SiteConfig => {
    const cleanedName = draftSiteName.trim() || 'ASHOK SURAJ GAME';
    const rawBonus = Number(draftWelcomeBonus);
    const cleanedBonus =
      Number.isFinite(rawBonus) && rawBonus >= 0
        ? Math.min(100000, Math.round((rawBonus + Number.EPSILON) * 100) / 100)
        : 0;
    const cleanedUpi = draftUpiId.trim() || 'ashoksurajgame.pay@okaxis';
    const cleanedQr = sanitizeSafeQrImageUrl(
      overrides?.qrOverride !== undefined ? overrides.qrOverride : draftUpiQrUrl
    );
    const cleanedWhatsapp = draftSupportWhatsapp.trim();
    const cleanedTelegram = draftSupportTelegram.trim();
    const cleanedWebsiteUrl =
      sanitizeWebsiteUrl(draftWebsiteUrl) || DEFAULT_WEBSITE_URL;
    const cleanedWebsiteQr = sanitizeSafeQrImageUrl(
      overrides?.websiteQrOverride !== undefined
        ? overrides.websiteQrOverride
        : draftWebsiteQrUrl
    );
    return {
      siteName: cleanedName,
      announcement: draftAnnouncement.trim(),
      welcomeBonus: cleanedBonus,
      upiId: cleanedUpi,
      upiName: draftUpiName.trim() || cleanedName,
      upiQrUrl: cleanedQr,
      qrUrl: cleanedQr,
      supportWhatsapp: cleanedWhatsapp ? sanitizeSupportWhatsapp(cleanedWhatsapp) : '',
      supportTelegram: cleanedTelegram ? sanitizeSupportTelegramUrl(cleanedTelegram) : '',
      websiteUrl: cleanedWebsiteUrl,
      websiteQrUrl: cleanedWebsiteQr,
    };
  };

  const handleQrGalleryFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    // Reset input so choosing the same file again still triggers onChange
    e.target.value = '';
    if (!file || uploadingQr || uploadingWebsiteQr || savingSettings) return;

    setUploadingQr(true);
    setSettingsFeedback(null);
    try {
      const compressedBase64 = await compressQrImageToBase64Jpeg(file);
      setDraftUpiQrUrl(compressedBase64);

      const nextConfig = buildNormalizedDraftConfig({ qrOverride: compressedBase64 });
      const res = await onSaveSiteConfig(nextConfig);
      const approxKb = Math.max(1, Math.round((compressedBase64.length * 0.75) / 1024));
      if (res.ok) {
        setSettingsFeedback({
          type: 'success',
          text: `QR photo compressed (${approxKb} KB JPEG) and saved directly to Firestore!`,
        });
      } else {
        setSettingsFeedback({
          type: 'error',
          text:
            res.error ||
            'QR photo compressed locally, but could not save to Firestore. Tap Save Platform Settings to retry.',
        });
      }
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not process the selected QR photo.',
      });
    } finally {
      setUploadingQr(false);
    }
  };

  const handleClearQrImage = async () => {
    if (uploadingQr || uploadingWebsiteQr || savingSettings) return;
    setDraftUpiQrUrl('');
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const res = await onSaveSiteConfig(buildNormalizedDraftConfig({ qrOverride: '' }));
      if (res.ok) {
        setSettingsFeedback({
          type: 'success',
          text: 'Custom QR removed. Deposit screen will now auto-generate a scannable UPI QR.',
        });
      } else {
        setSettingsFeedback({
          type: 'error',
          text: res.error || 'Could not clear QR in Firestore. Please retry.',
        });
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleWebsiteQrFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingQr || uploadingWebsiteQr || savingSettings) return;

    setUploadingWebsiteQr(true);
    setSettingsFeedback(null);
    try {
      const compressedBase64 = await compressQrImageToBase64Jpeg(file);
      setDraftWebsiteQrUrl(compressedBase64);

      const nextConfig = buildNormalizedDraftConfig({
        websiteQrOverride: compressedBase64,
      });
      const res = await onSaveSiteConfig(nextConfig);
      const approxKb = Math.max(1, Math.round((compressedBase64.length * 0.75) / 1024));
      if (res.ok) {
        setSettingsFeedback({
          type: 'success',
          text: `Website QR photo compressed (${approxKb} KB JPEG) and saved live!`,
        });
      } else {
        setSettingsFeedback({
          type: 'error',
          text:
            res.error ||
            'Website QR photo compressed locally, but could not save to Firestore. Tap Save Platform Settings to retry.',
        });
      }
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not process the selected Website QR photo.',
      });
    } finally {
      setUploadingWebsiteQr(false);
    }
  };

  const handleClearWebsiteQrImage = async () => {
    if (uploadingQr || uploadingWebsiteQr || savingSettings) return;
    setDraftWebsiteQrUrl('');
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const res = await onSaveSiteConfig(
        buildNormalizedDraftConfig({ websiteQrOverride: '' })
      );
      if (res.ok) {
        setSettingsFeedback({
          type: 'success',
          text: 'Custom Website QR removed. App will auto-generate a scannable QR from Official Website Link.',
        });
      } else {
        setSettingsFeedback({
          type: 'error',
          text: res.error || 'Could not clear Website QR in Firestore. Please retry.',
        });
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings || uploadingQr || uploadingWebsiteQr) return;
    setSettingsFeedback(null);
    const cleanedUpi = draftUpiId.trim() || 'ashoksurajgame.pay@okaxis';
    if (!cleanedUpi.includes('@')) {
      setSettingsFeedback({
        type: 'error',
        text: 'Please enter a valid UPI ID (e.g. yourname@okaxis).',
      });
      return;
    }

    const rawQrInput = draftUpiQrUrl.trim();
    if (rawQrInput && !sanitizeSafeQrImageUrl(rawQrInput)) {
      setSettingsFeedback({
        type: 'error',
        text: 'Please enter a valid HTTPS image URL or choose a QR photo from your gallery.',
      });
      return;
    }

    const rawWhatsappInput = draftSupportWhatsapp.trim();
    if (rawWhatsappInput && !sanitizeSupportWhatsapp(rawWhatsappInput)) {
      setSettingsFeedback({
        type: 'error',
        text: 'Please enter a valid WhatsApp number (e.g. 9571157445) or wa.me link.',
      });
      return;
    }

    const rawTelegramInput = draftSupportTelegram.trim();
    if (rawTelegramInput && !sanitizeSupportTelegramUrl(rawTelegramInput)) {
      setSettingsFeedback({
        type: 'error',
        text: 'Please enter a valid Telegram link (e.g. https://t.me/yourhandle or @yourhandle).',
      });
      return;
    }

    const rawWebsiteInput = draftWebsiteUrl.trim();
    if (rawWebsiteInput && !sanitizeWebsiteUrl(rawWebsiteInput)) {
      setSettingsFeedback({
        type: 'error',
        text: 'Please enter a valid Official Website / App URL (e.g. https://ashok-suraj-game.vercel.app).',
      });
      return;
    }

    const rawWebsiteQrInput = draftWebsiteQrUrl.trim();
    if (rawWebsiteQrInput && !sanitizeSafeQrImageUrl(rawWebsiteQrInput)) {
      setSettingsFeedback({
        type: 'error',
        text: 'Please enter a valid HTTPS Website QR image URL or upload a QR photo.',
      });
      return;
    }

    setSavingSettings(true);
    try {
      const nextConfig = buildNormalizedDraftConfig();
      const res = await onSaveSiteConfig(nextConfig);
      if (res.ok) {
        setSettingsFeedback({
          type: 'success',
          text: `Saved! UPI (${cleanedUpi}) & platform settings are now live across all devices.`,
        });
      } else {
        setSettingsFeedback({
          type: 'error',
          text: res.error || 'Could not save settings to Firestore. Please retry.',
        });
      }
    } finally {
      setSavingSettings(false);
    }
  };

  // Explicit defense-in-depth Admin role verification
  const verifiedAdmin =
    isConfiguredAdminMobile(currentAdminId) ||
    users.some(
      (u) => u.mobile === currentAdminId && u.role === 'admin' && u.status === 'active'
    );
  if (!verifiedAdmin) {
    return (
      <div className="min-h-screen bg-[#11131A] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-2xl p-6 text-center shadow-xl space-y-3">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <div className="text-base font-extrabold text-slate-900">
            Admin Access Restricted
          </div>
          <p className="text-xs text-slate-500">
            Your account does not have verified administrator privileges.
          </p>
          <button
            type="button"
            onClick={onExitToPlayer}
            className="w-full h-10 rounded-xl bg-[#E52B2B] text-white text-xs font-extrabold cursor-pointer"
          >
            Return to Player View
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#11131A] flex justify-center">
      <div className="w-full max-w-md mx-auto min-h-screen bg-[#F5F6FA] shadow-[0_0_60px_rgba(0,0,0,0.45)] pb-10 flex flex-col overflow-x-hidden">
        {/* Top Dark-Crimson Admin Bar */}
        <header className="bg-gradient-to-r from-[#181B24] via-[#222634] to-[#181B24] text-white px-4 py-3.5 sticky top-0 z-30 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                <Crown className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold tracking-tight truncate">
                  Admin Panel
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {siteConfig.siteName} Control Center
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onExitToPlayer}
                className="h-8 px-2.5 rounded-lg bg-[#E52B2B] hover:bg-[#CC1F28] text-white text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Player View</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition cursor-pointer"
                aria-label="Log Out"
                title="Log Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Admin Section Tabs */}
          <div className="mt-3 grid grid-cols-6 gap-1">
            {(
              [
                { id: 'overview', label: 'Overview', icon: LayoutDashboard },
                { id: 'control', label: 'Result', icon: Sliders },
                { id: 'users', label: 'Users', icon: Users },
                { id: 'requests', label: 'Requests', icon: Wallet },
                { id: 'support', label: 'Support', icon: Headphones },
                { id: 'settings', label: 'Settings', icon: Settings },
              ] as { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative py-2 px-0.5 rounded-xl flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                    active
                      ? 'bg-[#E52B2B] text-white shadow-sm'
                      : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[9.5px] font-bold leading-none whitespace-nowrap">
                    {tab.label}
                  </span>
                  {tab.id === 'requests' && totalPendingRequests > 0 && (
                    <span className="absolute -top-1 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-slate-950 font-mono-num text-[9px] font-black flex items-center justify-center">
                      {totalPendingRequests}
                    </span>
                  )}
                  {tab.id === 'support' && totalUnreadSupportCount > 0 && (
                    <span className="absolute -top-1 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white ring-1 ring-white/90 font-mono-num text-[9px] font-black flex items-center justify-center">
                      {totalUnreadSupportCount > 99 ? '99+' : totalUnreadSupportCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="p-3.5 space-y-3.5">
            {/* Active Period Live Card */}
            <div className="rounded-2xl bg-gradient-to-br from-[#F95959] to-[#CC1F28] text-white p-4 shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white/85">
                  Active Period ({MODE_MAP[controlMode].label})
                </span>
                <span className="font-mono-num text-sm font-black bg-black/20 px-2.5 py-0.5 rounded-lg">
                  {m1}{m2}:{s1}{s2}
                </span>
              </div>
              <div className="mt-1.5 font-mono-num text-lg font-black tracking-tight">
                {controlPeriodInfo.period}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-white/90">
                <span>
                  Mode:{' '}
                  <strong>
                    {lockedNumber !== null
                      ? `Locked → #${lockedNumber}`
                      : 'Auto / Random'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('control')}
                  className="underline font-bold cursor-pointer"
                >
                  Manage Result →
                </button>
              </div>
            </div>

            {/* 4 KPI Summary Cards */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs text-left hover:border-slate-200 transition cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-500">
                  Total Registered Users
                </div>
                <div className="mt-1.5 font-mono-num text-2xl font-black text-slate-900">
                  {users.length}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {users.filter((u) => u.status === 'active').length} active ·{' '}
                  {users.filter((u) => u.status === 'blocked').length} blocked
                </div>
              </button>

              <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs">
                <div className="text-[11px] font-semibold text-slate-500">
                  Bets Placed Today
                </div>
                <div className="mt-1.5 font-mono-num text-2xl font-black text-slate-900">
                  {betsToday.length}
                </div>
                <div className="mt-1 font-mono-num text-[11px] font-bold text-emerald-600">
                  Vol {formatINR(betsTodayVolume)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setRequestFilter('pending');
                  setActiveTab('requests');
                }}
                className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs text-left hover:border-emerald-200 transition cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-500">
                  Pending Deposits
                </div>
                <div className="mt-1.5 font-mono-num text-2xl font-black text-[#17B15E]">
                  {pendingDeposits.length}
                </div>
                <div className="mt-1 font-mono-num text-[11px] font-semibold text-slate-500">
                  {formatINR(pendingDeposits.reduce((s, r) => s + r.amount, 0))}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRequestFilter('pending');
                  setActiveTab('requests');
                }}
                className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs text-left hover:border-red-200 transition cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-500">
                  Pending Withdrawals
                </div>
                <div className="mt-1.5 font-mono-num text-2xl font-black text-[#EE3E3E]">
                  {pendingWithdraws.length}
                </div>
                <div className="mt-1 font-mono-num text-[11px] font-semibold text-slate-500">
                  {formatINR(pendingWithdraws.reduce((s, r) => s + r.amount, 0))}
                </div>
              </button>
            </div>

            {/* All 4 Timers Quick Status */}
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs">
              <div className="text-xs font-extrabold text-slate-900 mb-3">
                All WinGo Timers Live Status
              </div>
              <div className="divide-y divide-slate-100">
                {GAME_MODES.map((m) => {
                  const info = getPeriodInfoForTime(m.id, nowMs);
                  const nextInfo = getNextPeriodInfo(m.id, nowMs);
                  const tm = formatTimeMMSS(info.timeLeft);
                  const mPresets = periodPresets[m.id] ?? {};
                  const curLock =
                    typeof mPresets[info.period] === 'number'
                      ? mPresets[info.period]
                      : forcedResults[m.id];
                  const nxtLock =
                    typeof mPresets[nextInfo.period] === 'number'
                      ? mPresets[nextInfo.period]
                      : null;
                  return (
                    <div
                      key={m.id}
                      className="py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-800">{m.label}</div>
                        <div className="font-mono-num text-[10px] text-slate-400">
                          {info.period}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold ${
                            curLock !== null || nxtLock !== null
                              ? 'text-amber-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {curLock !== null
                            ? `Cur: #${curLock}`
                            : nxtLock !== null
                            ? `Next: #${nxtLock}`
                            : 'Auto'}
                        </span>
                        <span className="font-mono-num font-extrabold text-red-600 bg-red-50 px-2 py-0.5 rounded-md">
                          {tm.m1}{tm.m2}:{tm.s1}{tm.s2}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: LIVE RESULT CONTROL — "SET PERIOD RESULT" */}
        {activeTab === 'control' && (
          <div className="p-3.5 space-y-3.5">
            {/* Live Running Modes Selector (All 4 Modes with Countdown & Lock Status) */}
            <div className="grid grid-cols-4 gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-xs">
              {GAME_MODES.map((m) => {
                const mInfo = getPeriodInfoForTime(m.id, nowMs);
                const mNext = getNextPeriodInfo(m.id, nowMs);
                const mTm = formatTimeMMSS(mInfo.timeLeft);
                const mPresets = periodPresets[m.id] ?? {};
                const curL =
                  typeof mPresets[mInfo.period] === 'number'
                    ? mPresets[mInfo.period]
                    : forcedResults[m.id];
                const nxtL =
                  typeof mPresets[mNext.period] === 'number'
                    ? mPresets[mNext.period]
                    : null;
                const active = controlMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setControlMode(m.id)}
                    className={`py-2 px-1 rounded-xl flex flex-col items-center gap-0.5 transition cursor-pointer ${
                      active
                        ? 'bg-[#E52B2B] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-xs font-extrabold leading-none">
                      {m.shortLabel}
                    </span>
                    <span
                      className={`font-mono-num text-[10px] font-bold ${
                        active
                          ? mInfo.timeLeft <= 5
                            ? 'text-amber-200'
                            : 'text-white/90'
                          : mInfo.timeLeft <= 5
                          ? 'text-red-600'
                          : 'text-slate-400'
                      }`}
                    >
                      {mTm.m1}{mTm.m2}:{mTm.s1}{mTm.s2}
                    </span>
                    {(curL !== null || nxtL !== null) && (
                      <span
                        className={`mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-black leading-tight ${
                          active
                            ? 'bg-amber-300 text-slate-950'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        #{curL ?? nxtL}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Prominent "Set Period Result" Control Card */}
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-[#E52B2B]" />
                    <span>Set Period Result</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Direct Firestore lock — zero flash, never changes once shown
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] font-semibold text-slate-400">
                    {MODE_MAP[controlMode].label}
                  </div>
                  <div
                    className={`font-mono-num text-lg font-black leading-tight ${
                      controlPeriodInfo.timeLeft <= 5
                        ? 'text-[#E52B2B]'
                        : 'text-emerald-600'
                    }`}
                  >
                    {m1}{m2}:{s1}{s2}
                  </div>
                </div>
              </div>

              {/* Target Period Selector: Current Period vs Next Period */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetSlot('current')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    targetSlot === 'current'
                      ? 'bg-red-50/80 border-[#E52B2B] ring-1 ring-[#E52B2B]/30'
                      : 'bg-[#F8F9FC] border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wide text-[#E52B2B]">
                      Current Period
                    </span>
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                        currentPeriodLocked !== null
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {currentPeriodLocked !== null ? `#${currentPeriodLocked}` : 'AUTO'}
                    </span>
                  </div>
                  <div className="mt-1 font-mono-num text-[11px] font-extrabold text-slate-900 truncate">
                    {controlPeriodInfo.period}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Ends in {m1}{m2}:{s1}{s2}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTargetSlot('next')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    targetSlot === 'next'
                      ? 'bg-red-50/80 border-[#E52B2B] ring-1 ring-[#E52B2B]/30'
                      : 'bg-[#F8F9FC] border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wide text-indigo-700">
                      Next Period
                    </span>
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                        nextPeriodLocked !== null
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {nextPeriodLocked !== null ? `#${nextPeriodLocked}` : 'AUTO'}
                    </span>
                  </div>
                  <div className="mt-1 font-mono-num text-[11px] font-extrabold text-slate-900 truncate">
                    {nextPeriodInfo.period}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Upcoming round
                  </div>
                </button>
              </div>

              {/* 0-9 Number Ball Picker */}
              <div>
                <div className="flex items-center justify-between text-[11px] mb-2">
                  <span className="font-bold text-slate-700">
                    Choose Winning Number (0–9)
                  </span>
                  {draftNumber !== null && (
                    <span className="font-bold text-amber-700">
                      #{draftNumber} · {getColorsForNumber(draftNumber).join(' + ')} ·{' '}
                      {getSizeForNumber(draftNumber).toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {NUMBERS.map((num) => {
                    const isSelected = draftNumber === num;
                    const isSavedLock = activeTargetLocked === num;
                    const numVol =
                      targetSlot === 'current' ? livePeriodVolume.numbers[num] : 0;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          setDraftNumber(num);
                          if (presetFeedback?.type === 'error') setPresetFeedback(null);
                        }}
                        className={`relative flex flex-col items-center p-1.5 rounded-xl border transition cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-400/40 shadow-sm'
                            : 'bg-[#F8F9FC] border-slate-100 hover:border-slate-300'
                        }`}
                      >
                        <NumberBall num={num} size="sm" highlighted={isSelected} />
                        <span className="mt-1 font-mono-num text-[10px] font-bold text-slate-600">
                          {isSavedLock
                            ? 'LOCKED'
                            : numVol > 0
                            ? `₹${numVol}`
                            : getSizeForNumber(num) === 'big'
                            ? 'Big'
                            : 'Small'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Lock CTA + Auto/Clear Button */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={draftNumber === null || savingPreset}
                  onClick={handleLockTargetPeriod}
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#F95959] to-[#CC1F28] hover:brightness-105 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer active:scale-[0.98]"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {savingPreset
                      ? 'Saving Lock...'
                      : draftNumber !== null
                      ? `Lock #${draftNumber} for ${
                          targetSlot === 'current' ? 'Current' : 'Next'
                        } Period`
                      : `Select a Number to Lock`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={activeTargetLocked === null || savingPreset}
                  onClick={() =>
                    handleClearPeriodLock(targetPeriodId, targetSlot === 'current')
                  }
                  className="h-11 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                  title="Clear Lock & Return to Auto Mode"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Auto</span>
                </button>
              </div>

              {presetFeedback && (
                <div
                  className={`flex items-start gap-2 text-xs font-semibold rounded-xl px-3 py-2 border ${
                    presetFeedback.type === 'success'
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                      : 'text-red-700 bg-red-50 border-red-200'
                  }`}
                >
                  {presetFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  )}
                  <span>{presetFeedback.text}</span>
                </div>
              )}

              {/* Active Locked Presets Summary */}
              {upcomingModeLocks.length > 0 && (
                <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                  <div className="text-[11px] font-extrabold text-slate-700">
                    Active Locked Results ({MODE_MAP[controlMode].label})
                  </div>
                  {upcomingModeLocks.map((item) => (
                    <div
                      key={item.period}
                      className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <NumberBall num={item.number} size="xs" />
                        <div className="min-w-0">
                          <div className="font-mono-num text-[11px] font-extrabold text-slate-900 truncate">
                            {item.period}
                          </div>
                          <div className="text-[10px] font-bold text-amber-800">
                            {item.label} · {getColorsForNumber(item.number).join(' + ')} ·{' '}
                            {getSizeForNumber(item.number).toUpperCase()}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={savingPreset}
                        onClick={() =>
                          handleClearPeriodLock(
                            item.period,
                            item.period === controlPeriodInfo.period
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[10px] font-extrabold text-amber-900 hover:bg-amber-100 cursor-pointer shrink-0"
                      >
                        Clear
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Period Bet Volume Breakdown Card */}
            <div className="bg-[#181B24] text-white rounded-2xl p-4 shadow-md">
              <div className="flex items-center justify-between text-[11px] text-slate-300 mb-2.5">
                <span className="font-bold">
                  Current Round Live Bets ({controlPeriodInfo.period.slice(-6)})
                </span>
                <span className="font-mono-num font-extrabold text-white">
                  Total {formatINR(livePeriodVolume.total)}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 text-center">
                <div className="rounded-lg bg-emerald-500/20 border border-emerald-500/30 py-1.5 px-1 min-w-0">
                  <div className="text-[10px] font-bold text-emerald-300">Green</div>
                  <div className="font-mono-num text-[11px] font-extrabold mt-0.5 truncate">
                    ₹{livePeriodVolume.green}
                  </div>
                </div>
                <div className="rounded-lg bg-purple-500/20 border border-purple-500/30 py-1.5 px-1 min-w-0">
                  <div className="text-[10px] font-bold text-purple-300">Violet</div>
                  <div className="font-mono-num text-[11px] font-extrabold mt-0.5 truncate">
                    ₹{livePeriodVolume.violet}
                  </div>
                </div>
                <div className="rounded-lg bg-red-500/20 border border-red-500/30 py-1.5 px-1 min-w-0">
                  <div className="text-[10px] font-bold text-red-300">Red</div>
                  <div className="font-mono-num text-[11px] font-extrabold mt-0.5 truncate">
                    ₹{livePeriodVolume.red}
                  </div>
                </div>
                <div className="rounded-lg bg-amber-500/20 border border-amber-500/30 py-1.5 px-1 min-w-0">
                  <div className="text-[10px] font-bold text-amber-300">Big</div>
                  <div className="font-mono-num text-[11px] font-extrabold mt-0.5 truncate">
                    ₹{livePeriodVolume.big}
                  </div>
                </div>
                <div className="rounded-lg bg-blue-500/20 border border-blue-500/30 py-1.5 px-1 min-w-0">
                  <div className="text-[10px] font-bold text-blue-300">Small</div>
                  <div className="font-mono-num text-[11px] font-extrabold mt-0.5 truncate">
                    ₹{livePeriodVolume.small}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: USERS MANAGEMENT */}
        {activeTab === 'users' && (
          <div className="p-3.5 space-y-3">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by UID, Mobile, or Nickname..."
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-red-400"
              />
            </div>

            {/* Users List */}
            <div className="space-y-2.5">
              {filteredUsers.map((user) => {
                const isSelf = user.id === currentAdminId;
                const isBlocked = user.status === 'blocked';
                const isAdjusting = adjustTarget?.userId === user.id;

                return (
                  <div
                    key={user.id}
                    className={`bg-white rounded-2xl p-3.5 border shadow-xs ${
                      isBlocked ? 'border-red-200 bg-red-50/30' : 'border-slate-100'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900 truncate">
                            {user.nickname}
                          </span>
                          {user.role === 'admin' && (
                            <span className="text-[10px] font-extrabold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                              ADMIN
                            </span>
                          )}
                          {user.referralCommissionDisabled && (
                            <span className="text-[10px] font-extrabold text-orange-700 bg-orange-100 px-1.5 py-0.5 rounded">
                              MULTI-DEVICE
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono-num text-[11px] text-slate-500">
                          UID {user.uid} · +91 {user.mobile}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-sm font-black text-slate-900">
                          {formatINR(user.balance)}
                        </div>
                        <div
                          className={`text-[10px] font-extrabold mt-0.5 ${
                            isBlocked ? 'text-red-600' : 'text-emerald-600'
                          }`}
                        >
                          {isBlocked ? 'Blocked' : 'Active'}
                        </div>
                      </div>
                    </div>

                    {/* Action Row */}
                    <div className="mt-3 grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustError(null);
                          setAdjustTarget(
                            isAdjusting && adjustTarget?.mode === 'add'
                              ? null
                              : { userId: user.id, mode: 'add' }
                          );
                          setAdjustAmount('500');
                        }}
                        className="h-8 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Bal</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setAdjustError(null);
                          setAdjustTarget(
                            isAdjusting && adjustTarget?.mode === 'deduct'
                              ? null
                              : { userId: user.id, mode: 'deduct' }
                          );
                          setAdjustAmount('500');
                        }}
                        className="h-8 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                        <span>Deduct</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => onToggleBlockUser(user.id)}
                        className={`h-8 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          isBlocked
                            ? 'bg-slate-800 hover:bg-slate-900 text-white'
                            : 'bg-red-50 hover:bg-red-100 text-red-600'
                        }`}
                      >
                        {isBlocked ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Unblock</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>Block</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Inline Balance Adjustment Drawer */}
                    {isAdjusting && adjustTarget && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                        <div className="flex items-center gap-1.5">
                          {QUICK_ADJUST.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setAdjustAmount(String(amt))}
                              className={`flex-1 h-7 rounded-md font-mono-num text-[10px] font-bold cursor-pointer ${
                                adjustAmount === String(amt)
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              ₹{amt}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            disabled={adjustingBalance}
                            value={adjustAmount}
                            onChange={(e) => {
                              setAdjustError(null);
                              setAdjustAmount(e.target.value);
                            }}
                            className="flex-1 h-9 px-3 rounded-lg bg-[#F5F6FA] border border-slate-200 font-mono-num text-xs font-bold focus:outline-none focus:border-red-400 disabled:opacity-60"
                          />
                          <button
                            type="button"
                            disabled={adjustingBalance}
                            onClick={() =>
                              handleConfirmAdjust(
                                user.mobile || user.id,
                                adjustTarget.mode
                              )
                            }
                            className={`h-9 px-4 rounded-lg text-white text-xs font-extrabold cursor-pointer disabled:opacity-55 ${
                              adjustTarget.mode === 'add'
                                ? 'bg-[#17B15E]'
                                : 'bg-[#EE3E3E]'
                            }`}
                          >
                            {adjustingBalance
                              ? 'Saving...'
                              : adjustTarget.mode === 'add'
                              ? '+ Add'
                              : '− Deduct'}
                          </button>
                        </div>
                        {adjustError && (
                          <div className="flex items-start gap-1.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                            <span>{adjustError}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredUsers.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-400">
                  No users matched "{userQuery}".
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: DEPOSIT & WITHDRAW REQUESTS */}
        {activeTab === 'requests' && (
          <div className="p-3.5 space-y-3">
            {/* Filter Toggle */}
            <div className="grid grid-cols-2 gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-xs">
              <button
                type="button"
                onClick={() => setRequestFilter('pending')}
                className={`h-9 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  requestFilter === 'pending'
                    ? 'bg-[#E52B2B] text-white'
                    : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                Pending ({totalPendingRequests})
              </button>
              <button
                type="button"
                onClick={() => setRequestFilter('processed')}
                className={`h-9 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  requestFilter === 'processed'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                Processed ({paymentRequests.length - totalPendingRequests})
              </button>
            </div>

            {displayedRequests.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 text-center text-xs text-slate-400 border border-slate-100">
                {requestFilter === 'pending'
                  ? 'No pending deposit or withdrawal requests right now.'
                  : 'No processed requests yet.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedRequests.map((req) => {
                  const isDep = req.type === 'deposit';
                  const reqUser = users.find((u) => u.mobile === req.userId);
                  return (
                    <div
                      key={req.id}
                      className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md ${
                                isDep
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-orange-50 text-orange-700'
                              }`}
                            >
                              {isDep ? 'DEPOSIT' : 'WITHDRAW'}
                            </span>
                            {!isDep && req.method && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                                {req.method}
                              </span>
                            )}
                            <span className="font-mono-num text-[11px] text-slate-500">
                              UID {req.userUid}
                            </span>
                          </div>
                          <div className="mt-1 font-mono-num text-xs font-bold text-slate-800">
                            {reqUser ? `${reqUser.nickname} · ` : ''}+91 {req.userMobile}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="font-mono-num text-base font-black text-slate-900">
                            {formatINR(req.amount)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(req.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>

                      {/* UTR / UPI / Bank Details */}
                      <div className="bg-[#F5F6FA] rounded-xl px-3 py-2 flex items-start justify-between gap-2 text-xs">
                        <span className="text-slate-500 font-medium shrink-0">
                          {isDep ? '12-Digit UTR:' : req.method === 'bank' ? 'Bank:' : 'Payout:'}
                        </span>
                        <span className="font-mono-num font-bold text-slate-800 break-all text-right">
                          {req.reference}
                        </span>
                      </div>

                      {req.status === 'pending' && !isDep && (
                        <div className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
                          Balance already held from user wallet. Approve marks paid; Reject refunds automatically.
                        </div>
                      )}

                      {req.status === 'pending' ? (
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={processingReqId !== null}
                            onClick={() => handleRequestAction(req.id, 'approve')}
                            className="h-9 rounded-xl bg-[#17B15E] hover:bg-[#129A50] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {processingReqId === req.id ? 'Processing...' : 'Approve'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={processingReqId !== null}
                            onClick={() => handleRequestAction(req.id, 'reject')}
                            className="h-9 rounded-xl bg-[#EE3E3E] hover:bg-[#D92626] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>
                              {processingReqId === req.id ? 'Please wait...' : 'Reject'}
                            </span>
                          </button>
                        </div>
                      ) : (
                        <div
                          className={`text-xs font-extrabold text-center py-1.5 rounded-lg ${
                            req.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {req.status === 'approved'
                            ? 'Approved'
                            : isDep
                            ? 'Rejected'
                            : 'Rejected (Refunded to Wallet)'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: CUSTOMER SUPPORT CHAT */}
        {activeTab === 'support' && (
          <div className="p-3.5 space-y-3">
            {!activeSupportThread ? (
              <>
                <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-red-50 text-[#E52B2B] flex items-center justify-center">
                        <Headphones className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          Player Support Inbox
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {supportThreads.length} conversation
                          {supportThreads.length === 1 ? '' : 's'} · {totalUnreadSupportCount} unread
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={supportSearch}
                      onChange={(e) => setSupportSearch(e.target.value)}
                      placeholder="Search by mobile, UID, nickname, or message..."
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-red-400"
                    />
                  </div>
                </div>

                {filteredSupportThreads.length === 0 ? (
                  <div className="bg-white rounded-2xl p-10 text-center border border-slate-100 space-y-2">
                    <Headphones className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="text-xs font-bold text-slate-600">
                      {supportThreads.length === 0
                        ? 'No support messages yet.'
                        : 'No matching conversations found.'}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Messages sent by players via the Support icon will appear here in real time.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredSupportThreads.map((thread) => (
                      <button
                        key={thread.userMobile}
                        type="button"
                        onClick={() => {
                          setSelectedSupportMobile(thread.userMobile);
                          setSupportReplyError(null);
                          if (thread.unreadCount > 0) {
                            onMarkSupportThreadRead(thread.userMobile);
                          }
                        }}
                        className={`w-full bg-white rounded-2xl p-3.5 border text-left shadow-xs hover:border-red-200 transition cursor-pointer flex items-start gap-3 ${
                          thread.unreadCount > 0
                            ? 'border-red-200 bg-red-50/20'
                            : 'border-slate-100'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#F95959] to-[#CC1F28] text-white font-black text-sm flex items-center justify-center shrink-0">
                          {thread.userNickname.charAt(0).toUpperCase()}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-slate-900 truncate">
                              {thread.userNickname}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                              {new Date(thread.lastMessage.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          <div className="mt-0.5 flex items-center gap-2 flex-wrap text-[10.5px]">
                            <span className="font-mono-num font-bold text-slate-600">
                              +91 {thread.userMobile}
                            </span>
                            <span className="font-mono-num text-slate-400">
                              UID {thread.userUid}
                            </span>
                            <span className="font-mono-num font-extrabold text-emerald-600">
                              {formatINR(thread.balance)}
                            </span>
                          </div>

                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <p className="text-[11px] text-slate-500 truncate">
                              {thread.lastMessage.sender === 'admin' ? (
                                <span className="font-bold text-slate-700">You: </span>
                              ) : null}
                              {thread.lastMessage.text}
                            </p>
                            {thread.unreadCount > 0 ? (
                              <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white font-mono-num text-[10px] font-black flex items-center justify-center">
                                {thread.unreadCount}
                              </span>
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden flex flex-col min-h-[480px] max-h-[72vh]">
                {/* Active Thread Header */}
                <div className="px-3.5 py-3 bg-[#181B24] text-white flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSupportMobile(null);
                        setSupportReplyDraft('');
                        setSupportReplyError(null);
                      }}
                      className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer shrink-0"
                      aria-label="Back to Support Inbox"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold truncate">
                        {activeSupportThread.userNickname}
                      </div>
                      <div className="font-mono-num text-[10.5px] text-slate-300 truncate">
                        +91 {activeSupportThread.userMobile} · UID {activeSupportThread.userUid}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[9.5px] text-slate-400 font-semibold">Balance</div>
                    <div className="font-mono-num text-xs font-black text-emerald-400">
                      {formatINR(activeSupportThread.balance)}
                    </div>
                  </div>
                </div>

                {/* Chat Messages */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F5F6FA]">
                  {activeSupportThread.messages.map((msg) => {
                    const isAdmin = msg.sender === 'admin';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                            isAdmin
                              ? 'bg-[#181B24] text-white rounded-br-md'
                              : 'bg-white border border-slate-200/80 text-slate-800 rounded-bl-md'
                          }`}
                        >
                          <div
                            className={`text-[9.5px] font-extrabold mb-0.5 ${
                              isAdmin ? 'text-amber-300' : 'text-[#E52B2B]'
                            }`}
                          >
                            {isAdmin ? 'Admin Support' : activeSupportThread.userNickname}
                          </div>
                          <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                            {msg.text}
                          </p>
                          <div
                            className={`mt-1 text-[9.5px] text-right ${
                              isAdmin ? 'text-slate-400' : 'text-slate-400'
                            }`}
                          >
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={supportChatEndRef} />
                </div>

                {/* Reply Composer */}
                <div className="p-3 bg-white border-t border-slate-100 shrink-0 space-y-2">
                  {supportReplyError && (
                    <div className="flex items-start gap-1.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-2.5 py-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{supportReplyError}</span>
                    </div>
                  )}

                  <form onSubmit={handleSendAdminSupportReply} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={supportReplyDraft}
                      onChange={(e) => setSupportReplyDraft(e.target.value)}
                      maxLength={800}
                      placeholder="Type instant reply to player..."
                      className="flex-1 h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-red-400"
                    />
                    <button
                      type="submit"
                      disabled={!supportReplyDraft.trim() || sendingSupportReply}
                      className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 disabled:opacity-45 active:scale-95 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sendingSupportReply ? '...' : 'Reply'}</span>
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: SETTINGS */}
        {activeTab === 'settings' && (
          <div className="p-3.5">
            <form
              onSubmit={handleSaveSettingsSubmit}
              className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs space-y-4"
            >
              <div className="text-sm font-extrabold text-slate-900">
                Platform Configuration
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Website Name
                </label>
                <input
                  type="text"
                  value={draftSiteName}
                  onChange={(e) => setDraftSiteName(e.target.value)}
                  placeholder="ASHOK SURAJ GAME"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:border-red-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Scrolling Announcement (Marquee)
                </label>
                <textarea
                  rows={3}
                  value={draftAnnouncement}
                  onChange={(e) => setDraftAnnouncement(e.target.value)}
                  placeholder="Welcome announcement shown in the live ticker..."
                  className="w-full p-3 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-400 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Default Welcome Bonus (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num font-bold text-slate-500">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={draftWelcomeBonus}
                    onChange={(e) => setDraftWelcomeBonus(e.target.value)}
                    className="w-full h-11 pl-8 pr-4 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-bold text-slate-900 focus:outline-none focus:border-red-400"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Automatically credited to newly registered users.
                </p>
              </div>

              {/* Admin Deposit UPI & QR Configuration */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="text-xs font-extrabold text-slate-900">
                  Deposit UPI & QR Configuration
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Admin Deposit UPI ID
                  </label>
                  <input
                    type="text"
                    value={draftUpiId}
                    onChange={(e) => setDraftUpiId(e.target.value)}
                    placeholder="e.g. yourname@okaxis"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-xs font-bold text-slate-900 focus:outline-none focus:border-red-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    UPI Payee Display Name
                  </label>
                  <input
                    type="text"
                    value={draftUpiName}
                    onChange={(e) => setDraftUpiName(e.target.value)}
                    placeholder="ASHOK SURAJ GAME"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:border-red-400"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Custom QR Code Photo or Image URL (Optional)
                  </label>

                  {/* Direct Gallery Upload Button (auto-compresses to max 300x300 JPEG Base64) */}
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleQrGalleryFileChange}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingQr || savingSettings}
                      onClick={() => qrFileInputRef.current?.click()}
                      className="flex-1 h-10 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-55 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.98]"
                    >
                      <ImagePlus className="w-4 h-4 text-amber-300" />
                      <span>
                        {uploadingQr
                          ? 'Compressing & Saving QR...'
                          : 'Choose QR Photo from Gallery'}
                      </span>
                    </button>

                    {draftUpiQrUrl.trim() && (
                      <button
                        type="button"
                        disabled={uploadingQr || savingSettings}
                        onClick={handleClearQrImage}
                        className="h-10 px-3 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0 disabled:opacity-50"
                        title="Remove custom QR and use auto-generated UPI QR"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>

                  {/* Live Preview when a Gallery Photo or Custom QR URL is active */}
                  {sanitizeSafeQrImageUrl(draftUpiQrUrl) && (
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#F8F9FC] border border-slate-200">
                      <img
                        src={sanitizeSafeQrImageUrl(draftUpiQrUrl)}
                        alt="Saved Deposit QR Preview"
                        className="w-16 h-16 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-emerald-700">
                          {draftUpiQrUrl.startsWith('data:image/')
                            ? 'Gallery QR Photo Active'
                            : 'Custom QR URL Active'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {draftUpiQrUrl.startsWith('data:image/')
                            ? `Compressed JPEG (~${Math.max(
                                1,
                                Math.round((draftUpiQrUrl.length * 0.75) / 1024)
                              )} KB, max 300×300px)`
                            : 'Loaded from external image link'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Optional External QR URL Input */}
                  <input
                    type="text"
                    value={
                      draftUpiQrUrl.startsWith('data:image/') ? '' : draftUpiQrUrl
                    }
                    onChange={(e) => setDraftUpiQrUrl(e.target.value)}
                    placeholder={
                      draftUpiQrUrl.startsWith('data:image/')
                        ? 'Gallery QR photo saved (or paste HTTPS URL to replace)'
                        : 'Or paste custom QR image URL (leave blank for auto UPI QR)'
                    }
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-red-400"
                  />
                </div>
              </div>

              {/* Customer Support Contact Settings */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[#E52B2B]" />
                  <span>Customer Support Contacts</span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Support WhatsApp Number
                  </label>
                  <input
                    type="text"
                    value={draftSupportWhatsapp}
                    onChange={(e) => setDraftSupportWhatsapp(e.target.value)}
                    placeholder="e.g. 9571157445 (leave blank to hide)"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-xs font-bold text-slate-900 focus:outline-none focus:border-red-400"
                  />
                  <p className="text-[10.5px] text-slate-400 mt-1">
                    10-digit India number or full international digits / wa.me link.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Support Telegram Link
                  </label>
                  <input
                    type="text"
                    value={draftSupportTelegram}
                    onChange={(e) => setDraftSupportTelegram(e.target.value)}
                    placeholder="e.g. https://t.me/yourchannel or @yourhandle"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-400"
                  />
                  <p className="text-[10.5px] text-slate-400 mt-1">
                    Optional — Leave blank to hide Telegram button in Support modal.
                  </p>
                </div>
              </div>

              {/* Website & Share QR Settings */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-[#E52B2B]" />
                  <span>Website &amp; Share QR Settings</span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Official Website / App Link
                  </label>
                  <input
                    type="text"
                    value={draftWebsiteUrl}
                    onChange={(e) => setDraftWebsiteUrl(e.target.value)}
                    placeholder="https://ashok-suraj-game.vercel.app"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-400"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Website QR Code Image URL (Optional)
                  </label>

                  <input
                    ref={websiteQrFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleWebsiteQrFileChange}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingWebsiteQr || uploadingQr || savingSettings}
                      onClick={() => websiteQrFileInputRef.current?.click()}
                      className="flex-1 h-10 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-55 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.98]"
                    >
                      <ImagePlus className="w-4 h-4 text-amber-300" />
                      <span>
                        {uploadingWebsiteQr
                          ? 'Compressing & Saving...'
                          : 'Upload Website QR Photo'}
                      </span>
                    </button>

                    {draftWebsiteQrUrl.trim() && (
                      <button
                        type="button"
                        disabled={uploadingWebsiteQr || uploadingQr || savingSettings}
                        onClick={handleClearWebsiteQrImage}
                        className="h-10 px-3 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0 disabled:opacity-50"
                        title="Remove custom Website QR and use auto-generated QR"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={
                      draftWebsiteQrUrl.startsWith('data:image/')
                        ? ''
                        : draftWebsiteQrUrl
                    }
                    onChange={(e) => setDraftWebsiteQrUrl(e.target.value)}
                    placeholder={
                      draftWebsiteQrUrl.startsWith('data:image/')
                        ? 'Uploaded Website QR active (or paste HTTPS URL to replace)'
                        : 'Or paste .png/.jpg QR URL (leave blank for auto-generated QR)'
                    }
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-red-400"
                  />

                  {/* Live Website QR Code Preview */}
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F8F9FC] border border-slate-200">
                    {previewWebsiteQrSrc ? (
                      <img
                        src={previewWebsiteQrSrc}
                        alt="Live Website QR Preview"
                        onError={
                          previewWebsiteIsCustom
                            ? handlePreviewWebsiteQrError
                            : undefined
                        }
                        className="w-20 h-20 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                        Loading...
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-emerald-700">
                        {previewWebsiteIsCustom
                          ? draftWebsiteQrUrl.startsWith('data:image/')
                            ? 'Custom Website QR Photo Active'
                            : 'Custom Website QR URL Active'
                          : 'Auto-Generated Website QR Preview'}
                      </div>
                      <div className="font-mono-num text-[10.5px] text-slate-600 truncate mt-0.5">
                        {previewWebsiteUrl}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        Players can scan, copy, or download this QR in Promotion &amp; Account.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {settingsFeedback && (
                <div
                  className={`flex items-start gap-2 text-xs font-semibold rounded-xl px-3 py-2 border ${
                    settingsFeedback.type === 'success'
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                      : 'text-red-700 bg-red-50 border-red-200'
                  }`}
                >
                  {settingsFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  )}
                  <span>{settingsFeedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={savingSettings}
                className="w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 disabled:opacity-55 active:scale-[0.98] text-white font-extrabold text-sm shadow-md inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>
                  {savingSettings ? 'Saving to Firestore...' : 'Save Platform Settings'}
                </span>
              </button>
            </form>

            {/* Change Admin Password Card */}
            <form
              onSubmit={handlePasswordChangeSubmit}
              className="mt-4 bg-white rounded-2xl p-4 border border-slate-100 shadow-xs space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <KeyRound className="w-4 h-4 text-[#E52B2B]" />
                  <span>Change Admin Password</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPassFields((v) => !v)}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  {showPassFields ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Show</span>
                    </>
                  )}
                </button>
              </div>

              {passError && (
                <div className="flex items-start gap-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{passError}</span>
                </div>
              )}

              {passSuccess && (
                <div className="flex items-start gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{passSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Current Password
                </label>
                <input
                  type={showPassFields ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={currentAdminPass}
                  onChange={(e) => setCurrentAdminPass(e.target.value)}
                  placeholder="Enter current admin password"
                  className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  New Strong Password (min 8 chars)
                </label>
                <input
                  type={showPassFields ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newAdminPass}
                  onChange={(e) => setNewAdminPass(e.target.value)}
                  placeholder="Enter new strong password"
                  className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Confirm New Password
                </label>
                <input
                  type={showPassFields ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmAdminPass}
                  onChange={(e) => setConfirmAdminPass(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-400"
                />
              </div>

              <button
                type="submit"
                disabled={changingPass}
                className="w-full h-11 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-55 text-white font-extrabold text-xs shadow-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {changingPass ? 'Encrypting & Updating...' : 'Update Admin Password'}
                </span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
