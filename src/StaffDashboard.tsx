import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth, api } from './lib/api';
import {
  RefreshCw,
  LogOut,
  ShoppingBag,
  Clock3,
  CheckCircle2,
  Copy,
  Check,
  CalendarDays,
  ShieldCheck,
  Bell,
  X,
} from 'lucide-react';

type Order = {
  id: string;
  orderReference: string;
  name: string;
  phone: string;
  method: string;
  address?: string;
  notes?: string;
  items: { name: string; price: number; quantity: number }[];
  total: number;
  subtotal?: number;
  deliveryFee?: number;
  deliveryZone?: string;
  status: string;
  paymentStatus?: string;
  gcashReferenceNumber?: string;
  createdAt: string;
};

type Reservation = {
  id: string;
  requestType: 'coffee_bar' | 'bulk_order' | string;
  name: string;
  phone: string;
  date: string;
  time: string;
  guests: number;
  location?: string;
  details?: string;
  notes?: string;
  status: string;
  createdAt: string;
};

type GeneratedSms = { text: string; copied: boolean };

const statuses = [
  ['pending_confirmation', 'Pending'],
  ['confirmed', 'Confirmed'],
  ['preparing', 'Preparing'],
  ['out_for_delivery', 'Out for Delivery'],
  ['ready', 'Ready for Pickup'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
];

const reservationStatuses = [
  ['pending', 'Pending'],
  ['confirmed', 'Confirmed'],
  ['in_progress', 'In Progress'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
];

const peso = (amount: number) => '₱' + Number(amount || 0).toLocaleString('en-PH');

function manilaDateKey(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const part = (type: string) => parts.find(item => item.type === type)?.value || '';
  return part('year') + '-' + part('month') + '-' + part('day');
}

function dateKeyToUtc(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function orderReportPeriods(orders: Order[], now = new Date()) {
  const todayKey = manilaDateKey(now);
  const todayUtc = dateKeyToUtc(todayKey);
  const weekday = todayUtc.getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  const weekStart = new Date(todayUtc);
  weekStart.setUTCDate(weekStart.getUTCDate() - daysSinceMonday);
  const weekStartKey = weekStart.toISOString().slice(0, 10);
  const monthStartKey = todayKey.slice(0, 7) + '-01';

  const periods = {
    today: { orders: 0, sales: 0 },
    week: { orders: 0, sales: 0 },
    month: { orders: 0, sales: 0 },
  };

  orders.forEach(order => {
    const created = new Date(order.createdAt);
    if (Number.isNaN(created.getTime())) return;
    const key = manilaDateKey(created);
    const saleValue = order.status === 'cancelled' ? 0 : Number(order.total || 0);

    if (key === todayKey) {
      periods.today.orders += 1;
      periods.today.sales += saleValue;
    }
    if (key >= weekStartKey && key <= todayKey) {
      periods.week.orders += 1;
      periods.week.sales += saleValue;
    }
    if (key >= monthStartKey && key <= todayKey) {
      periods.month.orders += 1;
      periods.month.sales += saleValue;
    }
  });

  return periods;
}

function paymentStatusLabel(status?: string) {
  if (status === 'awaiting_delivery_fee') return 'Delivery fee needs confirmation';
  if (status === 'awaiting_payment') return 'Awaiting QR payment';
  if (status === 'awaiting_reference') return 'Awaiting customer reference';
  if (status === 'pending_verification') return 'Reference submitted · pending verification';
  if (status === 'verified') return 'Payment verified by staff';
  return 'Legacy order · payment status not recorded';
}

function reservationStatusLabel(status: string) {
  return reservationStatuses.find(item => item[0] === status)?.[1] || status;
}

function formatReservationTime(reservation: Reservation) {
  const date = new Date(reservation.date + 'T' + reservation.time + ':00');
  return date.toLocaleString('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function smsForOrder(order: Order, status: string) {
  const name = order.name || 'there';
  const reference = order.orderReference;
  switch (status) {
    case 'confirmed':
      return 'Hi ' + name + '! Your payment has been received, and your Paws & Brew order ' +
        reference + ' is confirmed. We are now preparing your order. Thank you for ordering with us!';
    case 'preparing':
      return 'Hi ' + name + '! Your Paws & Brew order ' + reference +
        ' is now being prepared. We will send you another update once it is ready. Thank you for waiting!';
    case 'out_for_delivery':
      return 'Hi ' + name + '! Your Paws & Brew order ' + reference +
        ' is now out for delivery. Please keep your phone available so our rider can contact you. Enjoy!';
    case 'ready':
      return 'Hi ' + name + '! Your Paws & Brew order ' + reference +
        ' is ready for pickup. Please message us to arrange collection. Thank you!';
    case 'completed':
      return 'Hi ' + name + '! Your Paws & Brew order ' + reference +
        ' has been completed. We hope you enjoyed your food and drinks. Thank you for supporting our small business!';
    case 'cancelled':
      return 'Hi ' + name + '. We are sorry, but your Paws & Brew order ' + reference +
        ' has been cancelled. Please contact us through our Facebook page if you need assistance. Thank you for understanding.';
    case 'pending_confirmation':
    default:
      return 'Hi ' + name + '! We received your Paws & Brew order ' + reference +
        '. Your order is pending confirmation. We will update you shortly. Thank you!';
  }
}

function smsForReservation(reservation: Reservation, status: string) {
  const name = reservation.name || 'there';
  const type = ({coffee_bar:'coffee bar',cocktail_bar:'cocktail bar',grazing_table:'grazing table',bulk_order:'bulk order'} as Record<string,string>)[reservation.requestType] || 'service request';
  const when = formatReservationTime(reservation);
  switch (status) {
    case 'confirmed':
      return 'Hi ' + name + '! Your Paws & Brew ' + type + ' for ' + when + ' is confirmed. Thank you!';
    case 'in_progress':
      return 'Hi ' + name + '! Our team is now working on your Paws & Brew ' + type + '. We will keep you updated.';
    case 'completed':
      return 'Hi ' + name + '! Your Paws & Brew ' + type + ' has been completed. Thank you for choosing us!';
    case 'cancelled':
      return 'Hi ' + name + '. Your Paws & Brew ' + type + ' record has been marked as cancelled. Please contact us if you need assistance.';
    case 'pending':
    default:
      return 'Hi ' + name + '! We have recorded your Paws & Brew ' + type + ' request for ' + when + '. We will confirm the details with you shortly.';
  }
}

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function urlBase64ToUint8Array(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export default function StaffDashboard() {
  const [user, setUser] = useState<{ email?: string; name?: string } | null>(null);
  const [checking, setChecking] = useState(true);
  const [googleBusy, setGoogleBusy] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const [googleClientId, setGoogleClientId] = useState('');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [feedback, setFeedback] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [filter, setFilter] = useState('active');
  const [reportPeriod, setReportPeriod] = useState<'today' | 'week' | 'month'>('today');
  const [exportMonth, setExportMonth] = useState(manilaDateKey(new Date()).slice(0, 7));
  const [exportType, setExportType] = useState('all');
  const [reservationFilter, setReservationFilter] = useState('all');
  const [reservationReportStatus, setReservationReportStatus] = useState('all');
  const [reservationTypeFilter, setReservationTypeFilter] = useState('all');
  const [reservationForm, setReservationForm] = useState({ requestType: 'coffee_bar', name: '', phone: '', date: '', time: '', guests: '1', location: '', details: '' });
  const [reservationCreateBusy, setReservationCreateBusy] = useState(false);
  const [busy, setBusy] = useState('');
  const [paymentBusy, setPaymentBusy] = useState('');
  const [deliveryFeeDrafts, setDeliveryFeeDrafts] = useState<Record<string, string>>({});
  const [deliveryZoneDrafts, setDeliveryZoneDrafts] = useState<Record<string, string>>({});
  const [reservationBusy, setReservationBusy] = useState('');
  const [reservationNotice, setReservationNotice] = useState('');
  const [generatedSms, setGeneratedSms] = useState<Record<string, GeneratedSms>>({});
  const [generatedReservationSms, setGeneratedReservationSms] =
    useState<Record<string, GeneratedSms>>({});
  const [loyaltyCode, setLoyaltyCode] = useState('');
  const [loyaltyRecoveryPhone, setLoyaltyRecoveryPhone] = useState('');
  const [loyaltyRecoveryUrl, setLoyaltyRecoveryUrl] = useState('');
  const [loyaltyCard, setLoyaltyCard] = useState<any>(null);
  const [loyaltyRewards, setLoyaltyRewards] = useState<any[]>([]);
  const [loyaltyInventory, setLoyaltyInventory] = useState<any[]>([]);
  const [loyaltyOwner, setLoyaltyOwner] = useState(false);
  const [loyaltyMessage, setLoyaltyMessage] = useState('');
  const [loyaltyBusy, setLoyaltyBusy] = useState(false);
  const [loyaltyPrize, setLoyaltyPrize] = useState('free_coffee');
  const [loyaltyAddQty, setLoyaltyAddQty] = useState('10');
  const [loyaltyCameraOn, setLoyaltyCameraOn] = useState(false);
  const loyaltyVideoRef = useRef<HTMLVideoElement>(null);
  const loyaltyStreamRef = useRef<MediaStream | null>(null);
  const knownReservationIds = useRef<Set<string>>(new Set());
  const initialReservationsLoaded = useRef(true);

  async function enablePushNotifications() {
    setPushBusy(true);
    setPushMessage('');
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        throw new Error('This browser does not support push notifications. Please use Chrome on Android or install the site as an app on a supported device.');
      }
      if (Notification.permission === 'denied') {
        throw new Error('Notifications are blocked for this site. Enable them in your browser or phone settings, then try again.');
      }
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Please allow notifications so this phone can receive new order and booking alerts.');
      const config = await api.get('/api/staff/push/config');
      const publicKey = String(config.data?.publicKey || '');
      if (!publicKey) throw new Error('Push notifications are not configured on the server yet.');
      const registration = await navigator.serviceWorker.register('/sw.js');
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      await api.post('/api/staff/push/subscribe', { subscription: subscription.toJSON() });
      setPushEnabled(true);
      setPushMessage('Notifications are enabled on this phone.');
    } catch (error) {
      setPushMessage(error instanceof Error ? error.message : 'Could not enable notifications. Please try again.');
    } finally {
      setPushBusy(false);
    }
  }



  async function startLoyaltyScanner() {
    try {
      const BarcodeDetectorCtor=(window as any).BarcodeDetector;
      if(!BarcodeDetectorCtor)throw new Error('QR camera scanning is not supported by this browser. Use a QR scanner app and enter the scanned card code instead.');
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});
      loyaltyStreamRef.current=stream;
      setLoyaltyCameraOn(true);
      if(loyaltyVideoRef.current){loyaltyVideoRef.current.srcObject=stream;await loyaltyVideoRef.current.play();}
      const detector=new BarcodeDetectorCtor({formats:['qr_code']});
      const scan=async()=>{
        if(!loyaltyStreamRef.current||!loyaltyVideoRef.current)return;
        try {
          const found=await detector.detect(loyaltyVideoRef.current);
          if(found?.length&&found[0].rawValue){
            const value=String(found[0].rawValue).trim();
            setLoyaltyCode(value);
            stopLoyaltyScanner();
            lookupLoyaltyCard(value);
            return;
          }
        } catch {}
        if(loyaltyStreamRef.current)window.setTimeout(scan,350);
      };
      window.setTimeout(scan,350);
    } catch(err) {
      setLoyaltyMessage(err instanceof Error?err.message:'Could not start the QR scanner.');
      stopLoyaltyScanner();
    }
  }

  function stopLoyaltyScanner() {
    loyaltyStreamRef.current?.getTracks().forEach(track=>track.stop());
    loyaltyStreamRef.current=null;
    setLoyaltyCameraOn(false);
  }

  useEffect(() => {
    if (loyaltyCameraOn && loyaltyVideoRef.current && loyaltyStreamRef.current) {
      loyaltyVideoRef.current.srcObject = loyaltyStreamRef.current;
      loyaltyVideoRef.current.play().catch(() => setLoyaltyMessage('Please allow camera access to scan loyalty QR codes.'));
    }
  }, [loyaltyCameraOn]);

  async function loadLoyaltyInventory() {
    try {
      const result=await api.get('/api/staff/loyalty/inventory');
      setLoyaltyInventory(result.data?.inventory||[]);
      setLoyaltyOwner(!!result.data?.owner);
    } catch { setLoyaltyMessage('Could not load loyalty prize inventory.'); }
  }

  async function lookupLoyaltyCard(value=loyaltyCode) {
    const code=String(value||'').trim();
    if(!code)return;
    setLoyaltyBusy(true);setLoyaltyMessage('');setLoyaltyCard(null);
    try {
      const result=await api.get('/api/staff/loyalty/'+encodeURIComponent(code));
      setLoyaltyCard(result.data?.card||null);
      setLoyaltyRewards(result.data?.rewards||[]);
      setLoyaltyOwner(!!result.data?.owner);
      setLoyaltyCode(code);
    } catch(err) {setLoyaltyMessage(err instanceof Error?err.message:'Loyalty card not found. Scan the customer QR code and try again.');}
    finally {setLoyaltyBusy(false);}
  }


  async function recoverLoyaltyCard() {
    const phone=loyaltyRecoveryPhone.trim();
    if(!phone)return;
    setLoyaltyBusy(true);setLoyaltyMessage('');setLoyaltyRecoveryUrl('');
    try {
      const result=await api.post('/api/staff/loyalty/recover',{phone});
      setLoyaltyCard(result.data?.card||null);
      setLoyaltyRewards(result.data?.rewards||[]);
      setLoyaltyOwner(!!result.data?.owner);
      setLoyaltyCode(String(result.data?.card?.id||''));
      const token=String(result.data?.token||'');
      if(!token)throw new Error('The card was found, but a new private link could not be generated.');
      setLoyaltyRecoveryUrl(window.location.origin+'/loyalty/card?token='+encodeURIComponent(token));
      setLoyaltyMessage('Existing loyalty card found. A new private link has been generated; the customer’s stamps and rewards are unchanged.');
    } catch(err) {setLoyaltyMessage(err instanceof Error?err.message:'Could not recover this loyalty card.');}
    finally {setLoyaltyBusy(false);}
  }

  async function copyRecoveredLoyaltyLink() {
    try {
      await navigator.clipboard.writeText(loyaltyRecoveryUrl);
      setLoyaltyMessage('Customer loyalty card link copied. Send it privately to the customer.');
    } catch {
      setLoyaltyMessage('Copy was blocked by this browser. You can select and copy the link shown below.');
    }
  }

  async function redeemLoyaltyReward(rewardId:string) {
    setLoyaltyBusy(true);setLoyaltyMessage('');
    try {
      await api.put('/api/staff/loyalty/rewards/'+encodeURIComponent(rewardId)+'/redeem',{});
      setLoyaltyRewards(current=>current.map(item=>item.id===rewardId?{...item,redeemedAt:new Date().toISOString()}:item));
      setLoyaltyMessage('Reward marked as redeemed.');
    } catch(err) {setLoyaltyMessage(err instanceof Error?err.message:'Could not redeem this reward.');}
    finally {setLoyaltyBusy(false);}
  }

  async function awardLoyaltyStamp() {
    if(!loyaltyCard)return;
    setLoyaltyBusy(true);setLoyaltyMessage('');
    try {
      const result=await api.post('/api/staff/loyalty/'+encodeURIComponent(loyaltyCard.id)+'/stamp',{});
      setLoyaltyCard((current:any)=>({...current,stamps:result.data.stamps,scratchBalance:result.data.scratchBalance}));
      setLoyaltyMessage(result.data.scratchUnlocked?'Stamp added! The customer unlocked a scratch card.':'One order stamp has been added.');
    } catch(err) {setLoyaltyMessage(err instanceof Error?err.message:'Could not award stamp.');}
    finally {setLoyaltyBusy(false);}
  }

  async function addLoyaltyInventory() {
    setLoyaltyBusy(true);setLoyaltyMessage('');
    try {
      await api.put('/api/staff/loyalty/inventory',{prizeKey:loyaltyPrize,addQuantity:Number(loyaltyAddQty)});
      await loadLoyaltyInventory();
      setLoyaltyMessage('Scratch-card inventory replenished.');
    } catch(err) {setLoyaltyMessage(err instanceof Error?err.message:'Could not update prize inventory.');}
    finally {setLoyaltyBusy(false);}
  }

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setMsg('');
    const errors: string[] = [];

    try {
      const orderResult = await api.get('/api/staff/orders');
      setOrders(orderResult.data?.orders ?? []);
    } catch {
      errors.push('Unable to load orders. Please refresh or use an authorized staff account.');
    }

    try {
      const reservationResult = await api.get('/api/staff/reservations');
      const nextReservations: Reservation[] = reservationResult.data?.reservations ?? [];

      if (initialReservationsLoaded.current) {
        nextReservations.forEach(reservation => knownReservationIds.current.add(reservation.id));
        initialReservationsLoaded.current = false;
        const pendingCount = nextReservations.filter(reservation => reservation.status === 'pending' && ['coffee_bar','cocktail_bar','grazing_table','bulk_order'].includes(reservation.requestType)).length;
        if (pendingCount > 0) {
          setReservationNotice(pendingCount + ' pending service request(s) need review.');
        }
      } else {
        const fresh = nextReservations.filter(reservation =>
          !knownReservationIds.current.has(reservation.id)
        );
        if (fresh.length > 0) {
          setReservationNotice('New service request recorded for ' + fresh[0].name + '.');
        }
        nextReservations.forEach(reservation => knownReservationIds.current.add(reservation.id));
      }

      setReservations(nextReservations);
    } catch {
      errors.push('Unable to load service request records.');
    }

    try {
      const feedbackResult = await api.get('/api/staff/feedback');
      setFeedback(feedbackResult.data?.feedback ?? []);
    } catch {
      errors.push('Unable to load customer reviews and complaints.');
    }
    setMsg(errors.join(' '));
    setLoading(false);
  }, [user]);

  useEffect(() => { if (user) loadLoyaltyInventory(); }, [user]);

  useEffect(() => {
    let live = true;
    api.get('/api/auth/config').then(result => {
      if (live) setGoogleClientId(String(result.data?.clientId ?? ''));
    }).catch(() => {
      if (live) setMsg('Google sign-in configuration could not be loaded. Please refresh or contact the site administrator.');
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    auth.getUser().then(currentUser => {
      if (live) setUser(currentUser ? { email: currentUser.email, name: currentUser.name } : null);
    }).catch(() => {
      if (live) setMsg('Unable to restore sign-in. Please try again.');
    }).finally(() => {
      if (live) setChecking(false);
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (user || checking) return;
    const container = googleButtonRef.current;
    if (!container) return;
    if (!googleClientId) {
      setMsg('Google sign-in is almost ready. The Google OAuth Client ID still needs to be added to Cloudflare Pages settings.');
      return;
    }
    let cancelled = false;
    const renderGoogleButton = () => {
      const google = (window as any).google;
      if (cancelled || !google?.accounts?.id || !googleButtonRef.current) return;
      google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: { credential?: string }) => {
          if (!response.credential) {
            setMsg('Google did not return a sign-in credential. Please try again.');
            return;
          }
          setMsg('');
          setGoogleBusy(true);
          try {
            const currentUser = await auth.signInWithGoogle(response.credential);
            if (!currentUser) throw new Error('Google sign-in could not be completed.');
            setUser({ email: currentUser.email, name: currentUser.name });
          } catch (error) {
            setMsg(error instanceof Error ? error.message : 'Google sign-in failed. Please try again.');
          } finally {
            setGoogleBusy(false);
          }
        },
      });
      google.accounts.id.renderButton(googleButtonRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: 320,
      });
    };
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity]');
    if ((window as any).google?.accounts?.id) {
      renderGoogleButton();
    } else if (existing) {
      existing.addEventListener('load', renderGoogleButton, { once: true });
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentity = 'true';
      script.onload = renderGoogleButton;
      script.onerror = () => setMsg('Google sign-in could not load. Please check your internet connection and refresh.');
      document.head.appendChild(script);
    }
    return () => { cancelled = true; };
  }, [user, checking, googleClientId]);

  useEffect(() => {
    if (!user) return;
    load();
    const timer = window.setInterval(() => { void load(); }, 20000);
    return () => window.clearInterval(timer);
  }, [user, load]);

  async function signout() {
    try { await auth.signOut(); } catch { /* Clear local dashboard state even if the session has expired. */ }
    setUser(null);
    setOrders([]);
    setReservations([]);
    setGeneratedSms({});
    setGeneratedReservationSms({});
    setReservationNotice('');
    knownReservationIds.current.clear();
    initialReservationsLoaded.current = true;
  }

  async function updateFeedbackStatus(item:any,status:string) {
    try {
      await api.put('/api/staff/feedback/'+encodeURIComponent(item.id),{status});
      setFeedback(current=>current.map(row=>row.id===item.id?{...row,status}:row));
    } catch(error) {
      setMsg(error instanceof Error?error.message:'Could not update feedback status.');
    }
  }

  async function updateOrder(order: Order, status: string) {
    setBusy(order.id);
    setMsg('');
    try {
      await api.put('/api/staff/orders/' + encodeURIComponent(order.id), { status });
      setGeneratedSms(current => ({
        ...current,
        [order.id]: { text: smsForOrder(order, status), copied: false },
      }));
      await load();
    } catch {
      setMsg('Could not update this order. Verify payment first if the order is awaiting GCash verification, then retry.');
    } finally {
      setBusy('');
    }
  }

  async function saveDeliveryFee(order: Order) {
    const fee = Number(deliveryFeeDrafts[order.id] ?? order.deliveryFee ?? 0);
    const zone = deliveryZoneDrafts[order.id] ?? order.deliveryZone ?? 'within_1km';
    setPaymentBusy(order.id); setMsg('');
    try { await api.put('/api/staff/orders/' + encodeURIComponent(order.id) + '/delivery-fee', { deliveryFee: fee, deliveryZone: zone }); setMsg('Delivery zone, fee, and final total saved. Copy the customer reply below and send it in your chat.'); await load(); }
    catch (error) { setMsg(error instanceof Error ? error.message : 'Could not save the delivery fee.'); }
    finally { setPaymentBusy(''); }
  }

  async function verifyPayment(order: Order) {
    setPaymentBusy(order.id);
    setMsg('');
    try {
      await api.put('/api/staff/orders/' + encodeURIComponent(order.id) + '/payment', {
        paymentStatus: 'verified',
      });
      setOrders(current => current.map(item =>
        item.id === order.id ? { ...item, paymentStatus: 'verified' } : item
      ));
      await load();
    } catch {
      setMsg('Could not mark payment as received. Check the order and try again.');
    } finally {
      setPaymentBusy('');
    }
  }

  async function createReservationRecord(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReservationCreateBusy(true);
    setMsg('');
    try {
      await api.post('/api/staff/reservations', {
        ...reservationForm,
        guests: Number(reservationForm.guests),
      });
      setReservationForm({ requestType: 'coffee_bar', name: '', phone: '', date: '', time: '', guests: '1', location: '', details: '' });
      setReservationFilter('all');
      setReservationTypeFilter('all');
      setMsg('Service request record added successfully.');
      await load();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Could not save the service request record.');
    } finally {
      setReservationCreateBusy(false);
    }
  }

  async function updateReservation(reservation: Reservation, status: string) {
    setReservationBusy(reservation.id);
    setMsg('');
    try {
      await api.put('/api/staff/reservations/' + encodeURIComponent(reservation.id), { status });
      setGeneratedReservationSms(current => ({
        ...current,
        [reservation.id]: {
          text: smsForReservation(reservation, status),
          copied: false,
        },
      }));
      await load();
    } catch {
      setMsg('Could not update this reservation. Please refresh and retry.');
    } finally {
      setReservationBusy('');
    }
  }

  async function copySms(id: string) {
    const item = generatedSms[id];
    if (!item) return;
    try {
      await navigator.clipboard.writeText(item.text);
      setGeneratedSms(current => ({
        ...current,
        [id]: { ...current[id], copied: true },
      }));
    } catch {
      setMsg('Copy was unavailable on this device. Please select and copy the message manually.');
    }
  }

  async function copyReservationSms(id: string) {
    const item = generatedReservationSms[id];
    if (!item) return;
    try {
      await navigator.clipboard.writeText(item.text);
      setGeneratedReservationSms(current => ({
        ...current,
        [id]: { ...current[id], copied: true },
      }));
    } catch {
      setMsg('Copy was unavailable on this device. Please select and copy the message manually.');
    }
  }

  const activeOrders = orders.filter(order =>
    !['completed', 'cancelled'].includes(order.status)
  ).length;
  const completedOrders = orders.filter(order => order.status === 'completed').length;
  const salesReport = useMemo(() => orderReportPeriods(orders), [orders]);
  const serviceReservations = reservations.filter(reservation => ['coffee_bar','cocktail_bar','grazing_table','bulk_order'].includes(reservation.requestType));
  const pendingReservations = serviceReservations.filter(reservation => reservation.status === 'pending').length;
  const shownReservations = useMemo(
    () => serviceReservations.filter(reservation =>
      (reservationFilter === 'all' || reservation.status === reservationFilter) &&
      (reservationTypeFilter === 'all' || reservation.requestType === reservationTypeFilter)
    ),
    [serviceReservations, reservationFilter, reservationTypeFilter]
  );
  const reservationReportCount = reservationReportStatus === 'all'
    ? serviceReservations.length
    : serviceReservations.filter(reservation => reservation.status === reservationReportStatus).length;
  const shownOrders = useMemo(
    () => orders.filter(order => filter === 'all' ||
      (filter === 'active'
        ? !['completed', 'cancelled'].includes(order.status)
        : order.status === filter)),
    [orders, filter]
  );

  function exportDashboardReport() {
    const inMonth = (value: string) => {
      const date = new Date(value);
      return !Number.isNaN(date.getTime()) && manilaDateKey(date).slice(0, 7) === exportMonth;
    };
    const monthOrders = orders.filter(order => inMonth(order.createdAt));
    const monthReservations = serviceReservations.filter(reservation => inMonth(reservation.createdAt));
    const safeMonth = exportMonth || manilaDateKey(new Date()).slice(0, 7);
    const filename = 'paws-and-brew-' + safeMonth;

    if (exportType === 'orders') {
      downloadCsv(filename + '-orders.csv',
        ['Order number','Order date','Customer name','Mobile number','Order type','Delivery address','Items','Subtotal (PHP)','Delivery fee (PHP)','Total (PHP)','Payment status','Order status','Notes'],
        monthOrders.map(order => [order.orderReference, order.createdAt, order.name, order.phone, order.method, order.address || '', order.items.map(item => item.quantity + ' x ' + item.name + ' (' + peso(item.price * item.quantity) + ')').join('; '), order.subtotal ?? '', order.deliveryFee ?? '', order.total, paymentStatusLabel(order.paymentStatus), order.status, order.notes || ''])
      );
      return;
    }

    if (exportType === 'sales') {
      const daily = new Map<string, { count: number; sales: number }>();
      monthOrders.forEach(order => {
        const key = manilaDateKey(new Date(order.createdAt));
        const entry = daily.get(key) || { count: 0, sales: 0 };
        entry.count += 1;
        if (order.status !== 'cancelled') entry.sales += Number(order.total || 0);
        daily.set(key, entry);
      });
      const rows = Array.from(daily.entries()).sort((a,b) => a[0].localeCompare(b[0])).map(([date, value]) => [date, value.count, value.sales.toFixed(2)]);
      const totalSales = monthOrders.reduce((sum, order) => sum + (order.status === 'cancelled' ? 0 : Number(order.total || 0)), 0);
      rows.push(['MONTH TOTAL', monthOrders.length, totalSales.toFixed(2)]);
      downloadCsv(filename + '-sales-summary.csv', ['Date','Number of orders','Sales (PHP)'], rows);
      return;
    }

    if (exportType === 'coffee_bar' || exportType === 'bulk_order') {
      const selected = monthReservations.filter(reservation => reservation.requestType === exportType);
      downloadCsv(filename + '-' + (exportType === 'coffee_bar' ? 'coffee-cocktail-reservations' : 'bulk-orders') + '.csv',
        ['Request type','Customer name','Mobile number','Event / required date','Time','Location / delivery address','Guests / quantity','Request details','Status','Date recorded'],
        selected.map(item => [({coffee_bar:'Coffee Bar',cocktail_bar:'Cocktail Bar',grazing_table:'Grazing Table',bulk_order:'Bulk Order'} as Record<string,string>)[item.requestType] || 'Service request', item.name, item.phone, item.date, item.time, item.location || '', item.guests || '', item.details || item.notes || '', reservationStatusLabel(item.status), item.createdAt])
      );
      return;
    }

    downloadCsv(filename + '-all-dashboard-records.csv',
      ['Record type','Reference','Date recorded','Customer name','Mobile number','Details / items','Location / address','Subtotal (PHP)','Delivery fee (PHP)','Total (PHP)','Payment status','Status'],
      [
        ...monthOrders.map(order => ['Online order', order.orderReference, order.createdAt, order.name, order.phone, order.items.map(item => item.quantity + ' x ' + item.name).join('; '), order.address || '', order.subtotal ?? '', order.deliveryFee ?? '', order.total, paymentStatusLabel(order.paymentStatus), order.status]),
        ...monthReservations.map(item => [item.requestType === 'bulk_order' ? 'Bulk order' : 'Coffee & cocktail bar reservation', item.id, item.createdAt, item.name, item.phone, item.details || item.notes || '', item.location || '', '', '', '', '', reservationStatusLabel(item.status)])
      ]
    );
  }

  if (checking) {
    return <main className="staff-page"><div className="staff-panel">Checking staff access…</div></main>;
  }

  if (!user) {
    return (
      <main className="staff-page">
        <section className="staff-panel staff-login">
          <div className="staff-mark">🐾</div>
          <p className="staff-eyebrow">PAWS & BREW · STAFF ONLY</p>
          <h1>Staff Dashboard</h1>
          <p className="staff-muted">
            Sign in with an authorized staff account to manage online orders and service requests.
          </p>
          {msg && <p className="staff-error">{msg}</p>}
          <div className="staff-google-login">
            <div ref={googleButtonRef} aria-label="Sign in with Google" />
            {googleBusy && <p className="staff-muted">Verifying your Google account…</p>}
          </div>
          <a href="/" className="staff-back">← Customer website</a>
        </section>
      </main>
    );
  }

  return (
    <main className="staff-page">
      <header className="staff-header">
        <div>
          <p className="staff-eyebrow">PAWS & BREW · STAFF ONLY</p>
          <h1>Staff Dashboard</h1>
          <p className="staff-muted">Signed in as {user.email || user.name}</p>
        </div>
        <div className="staff-actions">
          <button className="staff-secondary" onClick={enablePushNotifications} disabled={pushBusy || pushEnabled}>
            <Bell size={16} /> {pushBusy ? 'Enabling…' : pushEnabled ? 'Notifications on' : 'Enable notifications'}
          </button>
          <button className="staff-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={16} /> Refresh
          </button>
          <button className="staff-secondary" onClick={signout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>
      {pushMessage && <p className="staff-push-message" role="status">{pushMessage}</p>}
      <nav className="staff-sidebar" aria-label="Dashboard sections">
        <a href="#staff-overview">Overview</a><a href="#staff-orders">Orders</a><a href="#staff-services">Services</a><a href="#staff-feedback">Reviews &amp; Complaints</a><a href="#staff-loyalty">Customer Loyalty</a><a href="#staff-reports">Reports</a>
      </nav>


      <section className="staff-stats" id="staff-overview">
        <div className="staff-stat"><ShoppingBag /><b>{orders.length}<small>All orders</small></b></div>
        <div className="staff-stat"><Clock3 /><b>{activeOrders}<small>Active orders</small></b></div>
        <div className="staff-stat"><CalendarDays /><b>{pendingReservations}<small>Pending service requests</small></b></div>
        <div className="staff-stat"><CheckCircle2 /><b>{completedOrders}<small>Completed orders</small></b></div>
      </section>

      {reservationNotice && (
        <div className="staff-reservation-notice" role="status" aria-live="polite">
          <Bell size={18} />
          <span>{reservationNotice}</span>
          <button onClick={() => setReservationNotice('')} aria-label="Dismiss reservation notice">
            <X size={16} />
          </button>
        </div>
      )}

      {msg && <p className="staff-error">{msg}</p>}

      <section className="staff-section" id="staff-orders">
        <div className="staff-section-head">
          <div>
            <p className="staff-eyebrow">CUSTOMER ORDERS</p>
            <h2>Online orders</h2>
          </div>
          <span className="staff-muted">{orders.length} total</span>
        </div>

        <nav className="staff-filters">
          {['active', 'all', 'completed', 'cancelled'].map(value => (
            <button
              key={value}
              className={filter === value ? 'selected' : ''}
              onClick={() => setFilter(value)}
            >
              {value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </nav>

        {loading && !orders.length && <p>Loading orders…</p>}
        {!loading && !shownOrders.length && (
          <section className="staff-empty">
            <ShoppingBag />
            <h2>No orders to show</h2>
            <p>New customer orders appear here.</p>
          </section>
        )}

        <section className="staff-orders">
          {shownOrders.map(order => {
            const orderChoices = statuses.filter(status => {
              if (status[0] === 'out_for_delivery' && order.method !== 'Delivery') return false;
              if (status[0] === 'ready' && order.method === 'Delivery') return false;
              if (order.paymentStatus && order.paymentStatus !== 'verified' &&
                  !['pending_confirmation', 'cancelled'].includes(status[0])) return false;
              return true;
            });

            return (
              <article className="staff-order-card" key={order.id}>
                <div className="staff-order-top">
                  <b>{order.orderReference}</b>
                  <span className={'staff-status status-' + order.status}>
                    {statuses.find(status => status[0] === order.status)?.[1] || order.status}
                  </span>
                </div>
                <p className="staff-muted">{new Date(order.createdAt).toLocaleString('en-PH')}</p>
                <div className="staff-customer">
                  <h2>{order.name}</h2>
                  <a href={'tel:' + order.phone}>{order.phone}</a>
                  <span>
                    {order.method}{order.method === 'Delivery' && order.address ? ' · ' + order.address : ''}
                  </span>
                </div>
                <ul className="staff-items">
                  {(order.items || []).map((item, index) => (
                    <li key={index}>
                      {item.quantity} × {item.name}
                      <b>{peso(item.price * item.quantity)}</b>
                    </li>
                  ))}
                </ul>
                {order.notes && <p className="staff-notes">Note: {order.notes}</p>}
                <div className="staff-total">Total <strong>{peso(order.total)}</strong></div>

                {order.method === 'Delivery' && order.paymentStatus !== 'verified' && (
                  <section className="staff-payment-panel">
                    <b>Confirm delivery fee</b>
                    <p className="staff-muted">Choose the zone based on the customer's address. Choose the distance from Camella Milan. The first three zones set the fee automatically; beyond 4 km, enter the third-party rider's quoted fee.</p>
                    <label>Delivery zone
                      <select value={deliveryZoneDrafts[order.id] ?? order.deliveryZone ?? 'within_2km'} onChange={event => {
                        const zone = event.target.value;
                        setDeliveryZoneDrafts(current => ({ ...current, [order.id]: zone }));
                        const fixedFee: Record<string, number> = { within_1km: 0, from_1_2_to_2km: 75, from_2_1_to_4km: 150 };
                        if (zone in fixedFee) setDeliveryFeeDrafts(current => ({ ...current, [order.id]: String(fixedFee[zone]) }));
                      }}>
                        <option value="within_1km">Up to 1 km · Free delivery (₱0)</option>
                        <option value="from_1_2_to_2km">1.2 km to 2 km · ₱75</option>
                        <option value="from_2_1_to_4km">2.1 km to 4 km · ₱150</option>
                        
                        <option value="beyond_4km">Beyond 4 km · Third-party rider (enter quoted fee)</option>
                      </select>
                    </label>
                    <label>Delivery fee (₱)
                      <input type="number" min="0" step="1" value={deliveryFeeDrafts[order.id] ?? String(order.deliveryFee ?? 0)} onChange={event => setDeliveryFeeDrafts(current => ({ ...current, [order.id]: event.target.value }))} />
                    </label>
                    <button className="staff-verify-payment" disabled={paymentBusy === order.id} onClick={() => saveDeliveryFee(order)}>{paymentBusy === order.id ? 'Saving…' : 'Save delivery fee & final total'}</button>
                  </section>
                )}
                <section className="staff-payment-panel">
                  <div className="staff-payment-line"><b>Payment · Manual QR</b><span className={'staff-payment-status ' + (order.paymentStatus === 'verified' ? 'verified' : 'awaiting')}>{paymentStatusLabel(order.paymentStatus)}</span></div>
                  <p className="staff-muted">{order.paymentStatus === 'awaiting_delivery_fee' ? 'Agree on the delivery fee with the customer first.' : order.paymentStatus === 'awaiting_payment' ? 'Send the payment QR code after the customer agrees to the final total.' : order.paymentStatus === 'verified' ? 'Staff marked payment as received.' : 'Payment will be confirmed manually by staff.'}</p>
                  {order.paymentStatus === 'awaiting_payment' && <button className="staff-verify-payment" disabled={paymentBusy === order.id} onClick={() => verifyPayment(order)}><ShieldCheck size={16} />{paymentBusy === order.id ? 'Saving…' : 'Mark payment received'}</button>}
                  {order.method === 'Delivery' && order.paymentStatus === 'awaiting_payment' && <button className="staff-copy-sms" onClick={async () => {
                    const text = 'Hi ' + order.name + '! Thank you for your order ' + order.orderReference + '. Here is your order summary: Subtotal: ' + peso(order.subtotal ?? (order.total - (order.deliveryFee || 0))) + '; Delivery charge: ' + peso(order.deliveryFee || 0) + '; Total amount to pay: ' + peso(order.total) + '. Please confirm if you agree with the total. Once confirmed, we will send you the GCash QR code for payment. Thank you for choosing Paws & Brew!';
                    try { await navigator.clipboard.writeText(text); setMsg('Delivery-fee confirmation message copied. Paste it into your customer chat.'); } catch { setMsg('Could not copy the message. Please copy the fee and total from this order card.'); }
                  }}>Copy customer reply · delivery fee & total</button>}
                </section>

                <label className="staff-status-control">
                  Update order status
                  <select
                    value={order.status}
                    disabled={busy === order.id}
                    onChange={event => updateOrder(order, event.target.value)}
                  >
                    {orderChoices.map(status => (
                      <option key={status[0]} value={status[0]}>{status[1]}</option>
                    ))}
                  </select>
                </label>

                {generatedSms[order.id] && (
                  <section className="staff-sms-panel">
                    <div className="staff-sms-heading">
                      <b>Customer SMS · Ready to send</b>
                      <span>Copy and send manually</span>
                    </div>
                    <textarea readOnly value={generatedSms[order.id].text} rows={4} aria-label="Generated order SMS" />
                    <button className="staff-copy-sms" onClick={() => copySms(order.id)}>
                      {generatedSms[order.id].copied ? <Check size={16} /> : <Copy size={16} />}
                      {generatedSms[order.id].copied ? 'Copied' : 'Copy SMS'}
                    </button>
                  </section>
                )}
              </article>
            );
          })}
        </section>
      </section>

      <section className="staff-section" id="staff-services">
        <div className="staff-section-head">
          <div>
            <p className="staff-eyebrow">MANUAL SERVICE RECORDS</p>
            <h2>Coffee & cocktail bar reservations and bulk orders</h2>
          </div>
          <span className="staff-muted">{pendingReservations} pending · staff-managed records</span>
        </div>

        <form className="staff-service-form" onSubmit={createReservationRecord}>
          <div className="staff-form-intro">
            <b>Add a service request</b>
            <p>Record requests received by phone, Messenger, or in person. These entries are for staff tracking only and are not submitted by customers through the website.</p>
          </div>
          <label className="staff-form-field-wide">Request type
            <select value={reservationForm.requestType} onChange={event => setReservationForm(current => ({ ...current, requestType: event.target.value }))}>
              <option value="coffee_bar">Coffee Bar</option>
              <option value="cocktail_bar">Cocktail Bar</option>
              <option value="grazing_table">Grazing Table</option>
              <option value="bulk_order">Bulk Orders</option>
            </select>
          </label>
          <label>Customer name
            <input required value={reservationForm.name} onChange={event => setReservationForm(current => ({ ...current, name: event.target.value }))} placeholder="Full name" />
          </label>
          <label>Mobile number
            <input required type="tel" value={reservationForm.phone} onChange={event => setReservationForm(current => ({ ...current, phone: event.target.value }))} placeholder="09XX XXX XXXX" />
          </label>
          <label>Event / required date
            <input required type="date" value={reservationForm.date} onChange={event => setReservationForm(current => ({ ...current, date: event.target.value }))} />
          </label>
          <label>Time
            <input required type="time" value={reservationForm.time} onChange={event => setReservationForm(current => ({ ...current, time: event.target.value }))} />
          </label>
          <label className="staff-form-field-wide">Location / delivery address
            <input required value={reservationForm.location} onChange={event => setReservationForm(current => ({ ...current, location: event.target.value }))} placeholder="Event venue or delivery address" />
          </label>
          <label className="staff-form-field-wide">Number of guests / quantity (optional)
            <input type="number" min="1" value={reservationForm.guests} onChange={event => setReservationForm(current => ({ ...current, guests: event.target.value }))} />
          </label>
          <label className="staff-form-field-wide">Event details / items requested
            <textarea required rows={4} value={reservationForm.details} onChange={event => setReservationForm(current => ({ ...current, details: event.target.value }))} placeholder="Package, menu items, drinks, setup, special instructions, etc." />
          </label>
          <div className="staff-form-submit">
            <button className="staff-verify-payment" type="submit" disabled={reservationCreateBusy}>
              {reservationCreateBusy ? 'Saving record…' : 'Add service request'}
            </button>
          </div>
        </form>

        <div className="staff-service-filters">
          <label>Request type
            <select value={reservationTypeFilter} onChange={event => setReservationTypeFilter(event.target.value)}>
              <option value="all">All service requests</option>
              <option value="coffee_bar">Coffee Bar</option>
              <option value="cocktail_bar">Cocktail Bar</option>
              <option value="grazing_table">Grazing Table</option>
              <option value="bulk_order">Bulk Orders</option>
            </select>
          </label>
          <label>Status
            <select value={reservationFilter} onChange={event => setReservationFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {reservationStatuses.map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
          </label>
        </div>

        {!loading && !shownReservations.length && (
          <section className="staff-empty">
            <CalendarDays />
            <h2>{serviceReservations.length ? 'No requests match these filters' : 'No service requests recorded yet'}</h2>
            <p>Staff-entered coffee and cocktail bar reservations and bulk orders will appear here.</p>
          </section>
        )}

        <section className="staff-reservations-grid">
          {shownReservations.map(reservation => (
            <article className="staff-reservation-card" key={reservation.id}>
              <div className="staff-order-top">
                <b>{{coffee_bar:'Coffee Bar',cocktail_bar:'Cocktail Bar',grazing_table:'Grazing Table',bulk_order:'Bulk Order'}[reservation.requestType] || 'Service request'} · {reservation.name}</b>
                <span className={'staff-status status-' + reservation.status}>{reservationStatusLabel(reservation.status)}</span>
              </div>
              <p className="staff-muted">Recorded {new Date(reservation.createdAt).toLocaleString('en-PH')}</p>
              <div className="staff-reservation-details">
                <div className="staff-reservation-detail">
                  <small>Mobile number</small>
                  <a href={'tel:' + reservation.phone}>{reservation.phone}</a>
                </div>
                <div className="staff-reservation-detail">
                  <small>Event / required date</small>
                  <strong>{formatReservationTime(reservation)}</strong>
                </div>
                <div className="staff-reservation-detail">
                  <small>Location / delivery address</small>
                  <strong>{reservation.location || 'Not recorded'}</strong>
                </div>
                <div className="staff-reservation-detail">
                  <small>Guests / quantity</small>
                  <strong>{reservation.guests || 'Not recorded'}</strong>
                </div>
              </div>
              <div className="staff-reservation-notes">
                <b>Request details</b>
                <p>{reservation.details || reservation.notes || 'No details recorded.'}</p>
              </div>
              <label className="staff-status-control">
                Update request status
                <select value={reservation.status} disabled={reservationBusy === reservation.id} onChange={event => updateReservation(reservation, event.target.value)}>
                  {reservationStatuses.map(status => <option key={status[0]} value={status[0]}>{status[1]}</option>)}
                </select>
              </label>
              {generatedReservationSms[reservation.id] && (
                <section className="staff-sms-panel">
                  <div className="staff-sms-heading"><b>Customer message · Ready to send</b><span>Copy and send manually</span></div>
                  <textarea readOnly value={generatedReservationSms[reservation.id].text} rows={4} aria-label="Generated service request message" />
                  <button className="staff-copy-sms" onClick={() => copyReservationSms(reservation.id)}>
                    {generatedReservationSms[reservation.id].copied ? <Check size={16} /> : <Copy size={16} />}
                    {generatedReservationSms[reservation.id].copied ? 'Copied' : 'Copy message'}
                  </button>
                </section>
              )}
            </article>
          ))}
        </section>
      </section>

      <section className="staff-section staff-sales-report" id="staff-reports">
        <div className="staff-section-head">
          <div>
            <p className="staff-eyebrow">SALES OVERVIEW</p>
            <h2>Orders &amp; sales report</h2>
          </div>
          <span className="staff-muted">Philippine peso · Asia/Manila</span>
        </div>
        <div className="staff-report-controls">
          <label htmlFor="sales-period">Report period</label>
          <select id="sales-period" value={reportPeriod} onChange={event => setReportPeriod(event.target.value as 'today' | 'week' | 'month')}>
            <option value="today">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
          </select>
        </div>
        <div className="staff-report-grid">
          <article className="staff-report-card">
            <span>{reportPeriod === 'today' ? 'Today' : reportPeriod === 'week' ? 'This week (Monday to today)' : 'This month (1st to today)'}</span>
            <strong>{salesReport[reportPeriod].orders}</strong>
            <small>Number of orders</small>
            <b>{peso(salesReport[reportPeriod].sales)}</b>
            <small>Total sales</small>
          </article>
        </div>
        <p className="staff-report-note">
          Order counts include all orders received. Sales value excludes cancelled orders and includes
          orders awaiting payment verification. Amounts are based on the order date in Philippine time.
        </p>
      </section>

      <section className="staff-section staff-reservation-report">
        <div className="staff-section-head">
          <div>
            <p className="staff-eyebrow">BOOKING OVERVIEW</p>
            <h2>Service requests report</h2>
          </div>
          <span className="staff-muted">All staff-entered service requests</span>
        </div>
        <div className="staff-report-controls">
          <label htmlFor="reservation-report-status">Reservation status</label>
          <select
            id="reservation-report-status"
            value={reservationReportStatus}
            onChange={event => setReservationReportStatus(event.target.value)}
          >
            <option value="all">All service requests</option>
            {reservationStatuses.map(([status, label]) => (
              <option key={status} value={status}>{label}</option>
            ))}
          </select>
        </div>
        <div className="staff-report-grid">
          <article className="staff-report-card">
            <span>{reservationReportStatus === 'all' ? 'Total service requests' : reservationStatusLabel(reservationReportStatus) + ' service requests'}</span>
            <strong>{reservationReportCount}</strong>
            <small>{reservationReportStatus === 'all' ? 'All requests recorded' : 'Requests in selected status'}</small>
          </article>
        </div>
        <p className="staff-report-note">
          Select a status to review Coffee Bar, Cocktail Bar, Grazing Table, and Bulk Order requests.
        </p>
      </section>


      <section className="staff-section staff-feedback-section" id="staff-feedback">
        <div className="staff-section-head">
          <div><p className="staff-eyebrow">CUSTOMER VOICE</p><h2>Reviews &amp; Complaints</h2></div>
          <span className="staff-muted">{feedback.filter(item=>item.status==='new').length} new submissions</span>
        </div>
        {!feedback.length ? <section className="staff-empty"><h3>No customer feedback yet</h3><p>Reviews and private complaints submitted through the Welcome Hub will appear here.</p></section> :
          <div className="staff-feedback-list">{feedback.map(item=><article className="staff-feedback-card" key={item.id}>
            <div className="staff-order-top"><b>{item.type==='complaint'?'Private complaint':'Customer review'} · {item.name}</b><span className="staff-status">{item.rating}/5 ★</span></div>
            <p className="staff-muted">{new Date(item.createdAt).toLocaleString('en-PH')}</p>
            <p className="staff-feedback-message">{item.message}</p>
            <label className="staff-status-control">Submission status
              <select value={item.status} onChange={event=>updateFeedbackStatus(item,event.target.value)}>
                <option value="new">New</option><option value="under_review">Under Review</option><option value="resolved">Resolved</option><option value="approved_for_posting">Approved for Posting</option><option value="published">Published</option>
              </select>
            </label>
            {item.type==='complaint'&&<small className="staff-muted">Private complaint — never posted publicly automatically.</small>}
          </article>)}</div>}
      </section>

      <section className="staff-section staff-loyalty-section" id="staff-loyalty">
        <div className="staff-section-head">
          <div><p className="staff-eyebrow">PAWS & BREW REWARDS</p><h2>Digital loyalty cards</h2></div>
          <span className="staff-muted">10 visits = 1 scratch card</span>
        </div>
        <div className="staff-loyalty-panel">
          <h3>Find & recover a customer’s card</h3>
          <p className="staff-muted">If a customer loses their bookmark or private link, search using the mobile number they registered with. This recovers the existing card and keeps all stamps and rewards. Generating a new link replaces the previous private link.</p>
          {loyaltyOwner ? <div className="staff-loyalty-lookup">
            <label>Registered customer mobile number<input type="tel" value={loyaltyRecoveryPhone} onChange={e=>setLoyaltyRecoveryPhone(e.target.value)} placeholder="09XX XXX XXXX"/></label>
            <button className="staff-verify-payment" onClick={recoverLoyaltyCard} disabled={loyaltyBusy||!loyaltyRecoveryPhone.trim()}>{loyaltyBusy?'Searching…':'Find customer & generate link'}</button>
          </div> : <small>Only the loyalty program owner can recover customer links.</small>}
          {loyaltyRecoveryUrl&&<div className="staff-loyalty-rewards">
            <b>New private customer card link</b>
            <p className="staff-muted">Send this link directly to the customer. Their previous link will no longer work.</p>
            <input readOnly value={loyaltyRecoveryUrl} aria-label="Recovered private loyalty card link"/>
            <button className="staff-secondary" onClick={copyRecoveredLoyaltyLink}>Copy customer link</button>
          </div>}
        </div>
        <div className="staff-loyalty-panel">
          <p className="staff-muted">Scan the customer's QR code with a QR scanner, or enter the card code shown in the QR. Staff can look up cards; only the owner account can award order stamps.</p>
          <div className="staff-loyalty-lookup">
            <label>Customer QR / Loyalty Card ID<input value={loyaltyCode} onChange={e=>setLoyaltyCode(e.target.value)} placeholder="Scan QR code or enter customer card ID"/></label>
            <button className="staff-secondary" onClick={()=>lookupLoyaltyCard()} disabled={loyaltyBusy||!loyaltyCode.trim()}>{loyaltyBusy?'Checking…':'Find card'}</button>
            <button className="staff-secondary" onClick={loyaltyCameraOn?stopLoyaltyScanner:startLoyaltyScanner}>{loyaltyCameraOn?'Stop camera':'Scan QR with camera'}</button>
          </div>
          {loyaltyCameraOn&&<div className="staff-loyalty-camera"><video ref={loyaltyVideoRef} playsInline muted/><small>Point the camera at the customer's loyalty QR code.</small></div>}
          {loyaltyCard&&<div className="staff-loyalty-customer">
            <b>{loyaltyCard.name}</b><span>{loyaltyCard.phone}</span>
            <div className="staff-loyalty-progress">{loyaltyCard.stamps} / 10 order stamps · {loyaltyCard.scratchBalance} scratch card(s) available</div>
            {loyaltyOwner?<button className="staff-verify-payment" onClick={awardLoyaltyStamp} disabled={loyaltyBusy}>Approve order & add one stamp</button>:<small>Stamp awarding is restricted to the loyalty program owner.</small>}
            <div className="staff-loyalty-rewards"><b>Scratch-card rewards</b>{loyaltyRewards.length?loyaltyRewards.map(item=><div key={item.id}><span>{item.prizeName}</span>{item.redeemedAt?<small>Redeemed</small>:loyaltyOwner?<button className="staff-secondary" disabled={loyaltyBusy} onClick={()=>redeemLoyaltyReward(item.id)}>Mark redeemed</button>:<small>Not yet redeemed · owner approval required</small>}</div>):<small>No scratch-card rewards yet.</small>}</div>
          </div>}
          {loyaltyMessage&&<p className="staff-loyalty-message" role="status">{loyaltyMessage}</p>}
        </div>
        <div className="staff-loyalty-panel">
          <h3>Scratch-card prize inventory</h3>
          <p className="staff-muted">Initial inventory: 50 prizes. Replenish stock here when quantities run low.</p>
          <div className="staff-loyalty-inventory">
            {loyaltyInventory.map(item=><div key={item.prizeKey}><span>{item.prizeName}</span><b>{item.remaining} left</b></div>)}
          </div>
          {loyaltyOwner&&<div className="staff-loyalty-lookup staff-loyalty-replenish">
            <label>Prize<select value={loyaltyPrize} onChange={e=>setLoyaltyPrize(e.target.value)}>
              <option value="free_coffee">Free coffee</option><option value="free_drink">Free drink of choice</option><option value="discount_10">10% off on next order</option><option value="discount_20">20% off on next order</option>
            </select></label>
            <label>Additional quantity<input type="number" min="1" max="500" value={loyaltyAddQty} onChange={e=>setLoyaltyAddQty(e.target.value)}/></label>
            <button className="staff-verify-payment" onClick={addLoyaltyInventory} disabled={loyaltyBusy||Number(loyaltyAddQty)<1}>Add prize stock</button>
          </div>}
          {!loyaltyOwner&&<small>Only the owner can replenish prize inventory.</small>}
        </div>
      </section>

      <section className="staff-section staff-export-report">
        <div className="staff-section-head">
          <div>
            <p className="staff-eyebrow">REPORT DOWNLOADS</p>
            <h2>Generate dashboard reports</h2>
          </div>
          <span className="staff-muted">CSV · Excel / Google Sheets compatible</span>
        </div>
        <div className="staff-export-panel">
          <p className="staff-muted">Choose a month and the information you want to export. Reports use records currently available in the dashboard and Philippine time.</p>
          <div className="staff-export-controls">
            <label htmlFor="export-month">Report month
              <input id="export-month" type="month" value={exportMonth} onChange={event => setExportMonth(event.target.value)} />
            </label>
            <label htmlFor="export-type">Report type
              <select id="export-type" value={exportType} onChange={event => setExportType(event.target.value)}>
                <option value="all">All dashboard records</option>
                <option value="orders">Online orders</option>
                <option value="sales">Daily sales summary</option>
                <option value="coffee_bar">Coffee & cocktail bar reservations</option>
                <option value="bulk_order">Bulk orders</option>
              </select>
            </label>
          </div>
          <button className="staff-verify-payment staff-export-button" type="button" onClick={exportDashboardReport} disabled={!exportMonth}>
            Download CSV report
          </button>
          <small className="staff-report-note">Cancelled orders are included in the order count, but excluded from sales totals. Service request reports include staff-entered records only.</small>
        </div>
      </section>

      <footer className="staff-footer">
        Live updates across staff devices · SMS messages are copied for staff to send manually ·
        <a href="#home"> Customer website</a>
      </footer>
    </main>
  );
}
