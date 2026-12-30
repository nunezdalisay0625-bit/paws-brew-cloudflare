import { useEffect, useMemo, useState } from 'react';
import StaffDashboard from './StaffDashboard';
import { api } from './lib/api';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Coffee,
  PawPrint,
  ShoppingBag,
  ShoppingCart,
  Plus,
  Minus,
  Truck,
  MessageCircle,
  X,
} from 'lucide-react';

const FACEBOOK = 'https://www.facebook.com/share/19q1P79xy7/';
const FACEBOOK_REVIEW = 'https://www.facebook.com/pawsandbrewpolangui';

const menu: Array<{ category: string; note?: string; items: [string, number, string?][] }> = [
  {
    category: 'Food & Snacks',
    items: [
      ['Chocolate Heaven Waffles', 149],
      ['Blueberry Waffles', 149],
      ['Strawberry Waffles', 149],
      ['Cheesy Chicken Empanada', 105],
      ['Nachos (Solo)', 70],
      ['Nachos (Family)', 150],
      ['Chicken Wrap', 149],
      ['Cheesy Beef Quesadilla (3 pcs)', 149],
      ['Soft Tacos (3 pcs)', 149],
      ['Mango Kani Salad Bowl', 169],
      ['Waldorf Salad Bowl', 169],
      ['Chicken Caesar Salad Bowl', 169],
      ['Hungarian Sausage', 180, 'Served with fried rice and egg'],
      ['Chicken Popcorn – Honey Sriracha', 180, 'Served with fried rice and egg'],
      ['Chicken Popcorn – Four Seasons', 180, 'Served with fried rice and egg'],
      ['Chicken Popcorn – Spicy Texas BBQ', 180, 'Served with fried rice and egg'],
    ],
  },
  {
    category: 'Coffee',
    items: [
      ['Americano', 69],
      ['Spanish Latte', 89],
      ['Caramel Macchiato', 89],
      ['French Vanilla', 89],
      ['White Chocolate Mocha', 89],
      ['Mocha', 89],
      ['Drip Coffee', 89],
      ['Egg Coffee', 120],
    ],
  },
  {
    category: 'Fruit Soda',
    items: [
      ['Sparkling Blueberry', 69],
      ['Sparkling Lychee', 69],
      ['Sparkling Mango', 69],
    ],
  },
  {
    category: 'Milkshakes',
    items: [
      ['Strawberry Milkshake', 95],
      ['Blueberry Milkshake', 95],
      ['Lychee Milkshake', 95],
      ['Mango Milkshake', 95],
      ['Mixed Berries Milkshake', 125],
    ],
  },
  {
    category: 'Cocktails',
    note: 'Available for home orders and special occasions. Please enjoy responsibly.',
    items: [
      ['Margarita', 205],
      ['Tequila Sunrise', 205],
      ['Blue Splash', 205],
      ['Tequila Mojito (Blueberry)', 205],
      ['Tequila Mojito (Strawberry)', 205],
      ['Tequila Mojito (Lime)', 205],
    ],
  },
];


function LoyaltyPortal() {
  const path='/' + window.location.pathname.split('/').filter(Boolean).join('/');
  const params=new URLSearchParams(window.location.search);
  const [name,setName]=useState('');
  const [phone,setPhone]=useState('');
  const [email,setEmail]=useState('');
  const [token]=useState(params.get('token')||'');
  const [card,setCard]=useState<any>(null);
  const [rewards,setRewards]=useState<any[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [revealed,setRevealed]=useState('');
  const [copied,setCopied]=useState(false);
  const [showStampPopup,setShowStampPopup]=useState(false);
  const cardUrl=token ? window.location.origin+'/loyalty/card?token='+encodeURIComponent(token) : '';
  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError('');
    try {
      const result=await api.post('/api/loyalty/register',{name,phone,email});
      const nextToken=String(result.data?.token||'');
      if(!nextToken)throw new Error('Your loyalty card could not be created. Please try again.');
      window.location.href='/loyalty/card?token='+encodeURIComponent(nextToken);
    } catch(err) {setError(err instanceof Error?err.message:'Registration failed. Please try again.');}
    finally {setBusy(false);}
  }
  async function loadCard(currentToken:string,silent=false) {
    if(!silent)setBusy(true);setError('');
    try {
      const result=await api.get('/api/loyalty/card?token='+encodeURIComponent(currentToken));
      const nextCard=result.data.card;
      const totalStamps=Number(nextCard.totalStamps||0);
      const seenKey='paws-brew-seen-stamps:'+currentToken;
      const previouslySeen=window.localStorage.getItem(seenKey);
      if(previouslySeen===null)window.localStorage.setItem(seenKey,String(totalStamps));
      else if(totalStamps>Number(previouslySeen)) {
        setShowStampPopup(true);
        window.localStorage.setItem(seenKey,String(totalStamps));
      }
      setCard(nextCard);setRewards(result.data.rewards||[]);
    } catch(err) {if(!silent)setError(err instanceof Error?err.message:'Could not load your loyalty card.');}
    finally {if(!silent)setBusy(false);}
  }
  async function scratch() {
    if(!token||busy)return;
    setBusy(true);setError('');
    try {
      const result=await api.post('/api/loyalty/scratch',{token});
      setRevealed(String(result.data?.reward?.prizeName||''));
      await loadCard(token);
    } catch(err) {setError(err instanceof Error?err.message:'Could not open your scratch card.');}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(path==='/loyalty/card'&&token){loadCard(token);const refresh=window.setInterval(()=>loadCard(token,true),10000);return ()=>window.clearInterval(refresh);}},[]);
  async function copyLink() {
    try {await navigator.clipboard.writeText(cardUrl);setCopied(true);} catch {setError('Please copy this page link from your browser address bar.');}
  }
  const qrUrl=card?.id ? 'https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=12&data='+encodeURIComponent(card.id) : '';
  return <main className="loyalty-page">
    <a className="loyalty-back" href="/">← Paws & Brew</a>
    <section className="loyalty-card-shell">
      <span className="eyebrow dark">PAWS & BREW REWARDS</span>
      {path==='/loyalty/register' ? <>
        <h1>Join our loyalty club</h1>
        <p>Register once to receive your personal digital loyalty card. Earn one stamp for every order, regardless of order amount.</p>
        <form className="loyalty-form" onSubmit={register}>
          <label>Full name<input required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Your full name"/></label>
          <label>Mobile number<input required type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="09XX XXX XXXX"/></label>
          <label>Email address (optional)<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>
          {error&&<p className="loyalty-error">{error}</p>}
          <button className="primary-btn" disabled={busy}>{busy?'Creating card…':'Create my loyalty card'}</button>
        </form>
        <small className="loyalty-privacy">Your card details are view-only after registration. Keep your personal card link private.</small>
      </> : <>
        <h1>Your digital loyalty card</h1>
        {busy&&!card?<p>Loading your card…</p>:error&&!card?<p className="loyalty-error">{error}</p>:card&&<>
          <div className="loyalty-customer"><b>{card.name}</b><span>{card.phone}</span></div>
          <div className="loyalty-card-id"><small>YOUR LOYALTY CARD ID</small><strong>{card.id}</strong><small>Give this ID to Paws & Brew staff if they need to look up your card manually.</small></div>
          <div className="loyalty-progress">
            <div className="loyalty-progress-head"><b>Order stamps</b><strong>{card.stamps} / 10</strong></div>
            <div className="loyalty-stamp-grid">{Array.from({length:10},(_,i)=><span key={i} className={i<card.stamps?'earned':''}>{i<card.stamps?'🐾':i+1}</span>)}</div>
            <small>One stamp for every order. Every 10 orders unlocks one scratch card.</small>
          </div>
          <div className="loyalty-qr"><img src={qrUrl} alt="Your loyalty QR code"/><b>Your personal QR code</b><small>Present this QR code with every online order so our team can identify your loyalty card and add your order stamp.</small></div>
          <div className="loyalty-scratch">
            <span className="eyebrow dark">SCRATCH & WIN</span>
            <h2>{card.scratchBalance} scratch card{card.scratchBalance===1?'':'s'} available</h2>
            {card.scratchBalance>0?<button className="loyalty-scratch-button" disabled={busy} onClick={scratch}>{busy?'Opening…':'Tap to scratch and reveal your prize'}</button>:<p>Complete 10 visits to unlock your next scratch card.</p>}
            {revealed&&<div className="loyalty-prize-reveal"><small>YOU WON!</small><strong>{revealed}</strong><span>Show this reward to Paws & Brew staff to redeem it.</span></div>}
            {error&&<p className="loyalty-error">{error}</p>}
          </div>
          <div className="loyalty-history"><b>Your rewards</b>{rewards.length?rewards.map((r:any)=><div key={r.id}><span>{r.prize_name}</span><small>{r.redeemed_at?'Redeemed':'Not yet redeemed'} · {new Date(r.created_at).toLocaleDateString('en-PH')}</small></div>):<p>No rewards yet. Keep ordering!</p>}</div>
          <div className="loyalty-history loyalty-review-invite"><b>Enjoying your Paws & Brew experience? 💛</b><p>We’d love to hear from you! Leave us a review on Facebook and help more Ka-Paws discover us. 🐾☕</p><a className="primary-btn" href={FACEBOOK_REVIEW} target="_blank" rel="noreferrer">Leave us a Facebook Review</a></div>
          {showStampPopup&&<div className="modal-backdrop loyalty-thanks-backdrop" role="presentation"><div className="booking-modal loyalty-thanks-modal" role="dialog" aria-modal="true" aria-labelledby="loyalty-thanks-title"><button className="close-modal" onClick={()=>setShowStampPopup(false)} aria-label="Close">×</button><span className="eyebrow dark">PAWS & BREW REWARDS</span><h2 id="loyalty-thanks-title">🐾 Thank You, Ka-Paw! 💛</h2><p><b>Your order stamp has been added!</b></p><p>Thank you for your continued love and support. Every order means so much to us, and we’re grateful to have you as part of the Paws & Brew family.</p><h3>We’d love to hear from you!</h3><p>Your feedback helps us serve you better. If you enjoyed your Paws & Brew experience, please take a moment to leave us a review on Facebook.</p><a className="primary-btn" href={FACEBOOK_REVIEW} target="_blank" rel="noreferrer">Leave a Facebook Review</a><button className="loyalty-copy" onClick={()=>setShowStampPopup(false)}>Maybe later</button><small>Thank you for supporting Paws & Brew! 🐾☕</small></div></div>}
          <button className="loyalty-copy" onClick={copyLink}>{copied?'Card link copied':'Copy my private card link'}</button>
        </>}
      </>}
    </section>
  </main>;
}


function WelcomeHub() {
  return <main className="welcome-page">
    <div className="welcome-lights" aria-hidden="true">✦　✧　✦　✧　✦　✧　✦</div>
    <section className="welcome-shell">
      <img src="/resources/paws-and-brew-logo.png" alt="Paws & Brew" className="welcome-logo"/>
      <h1>Welcome to<br/><em>Paws &amp; Brew</em></h1>
      <p className="welcome-intro">Good coffee, good food, and happy paws — made fresh and delivered with care.</p>
      <div className="welcome-actions">
        <a href="/"><span>☕</span><b>Order Here</b><small>Browse our menu and order for delivery</small><strong>→</strong></a>
        <a href="/loyalty/register"><span>🐾</span><b>My Loyalty Card</b><small>Join our rewards club and collect stamps</small><strong>→</strong></a>
        <a href="/feedback"><span>💛</span><b>Leave a Review</b><small>Share a review or send us private feedback</small><strong>→</strong></a>
        <a href="/services"><span>🎉</span><b>Bulk & Special Events</b><small>Coffee bar, cocktail bar, grazing table, and bulk orders</small><strong>→</strong></a>
      </div>
      <p className="welcome-footer">Made with love for our Ka-Paws · San Pedro, Laguna</p>
      <div className="welcome-decor">🎄　☕　🐾　🎄</div>
    </section>
  </main>;
}

function FeedbackPage() {
  const [name,setName]=useState('');
  const [rating,setRating]=useState(5);
  const [message,setMessage]=useState('');
  const [type,setType]=useState<'review'|'complaint'>('review');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');
    try{await api.post('/api/feedback',{name,rating,message,type});setDone(true);}
    catch(err){setError(err instanceof Error?err.message:'We could not send your feedback. Please try again.');}
    finally{setBusy(false);}
  }
  return <main className="loyalty-page">
    <a className="loyalty-back" href="/welcome">← Welcome to Paws & Brew</a>
    <section className="loyalty-card-shell">
      <span className="eyebrow dark">YOUR VOICE MATTERS</span>
      {done?<><h1>Thank you, Ka-Paw! 💛</h1><p>Your {type} has been sent privately to our team. We appreciate you taking the time to share it.</p><a className="primary-btn" href="/welcome">Back to Welcome Hub</a></>:<>
        <h1>Share your experience</h1>
        <p>Your feedback helps us serve you better. Complaints are sent privately to our team and are never published automatically.</p>
        <form className="loyalty-form" onSubmit={submit}>
          <label>Your name<input required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label>
          <label>What would you like to send?
            <select value={type} onChange={e=>setType(e.target.value as 'review'|'complaint')}><option value="review">Review</option><option value="complaint">Private complaint</option></select>
          </label>
          <label>Rating
            <select value={rating} onChange={e=>setRating(Number(e.target.value))}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} star{n===1?'':'s'}</option>)}</select>
          </label>
          <label>Your feedback<textarea required minLength={5} maxLength={3000} rows={5} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Tell us about your experience..."/></label>
          {error&&<p className="loyalty-error">{error}</p>}
          <button className="primary-btn" disabled={busy}>{busy?'Sending…':'Submit feedback'}</button>
        </form>
      </>}
    </section>
  </main>;
}

function ServicesPage() {
  const [form,setForm]=useState({requestType:'coffee_bar',name:'',phone:'',date:'',time:'',guests:'1',location:'',details:''});
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [done,setDone]=useState(false);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');
    try{await api.post('/api/reservations',{...form,guests:Number(form.guests),pets:false,notes:form.details});setDone(true);}
    catch(err){setError(err instanceof Error?err.message:'We could not send your request. Please try again.');}
    finally{setBusy(false);}
  }
  const change=(key:string,value:string)=>setForm(current=>({...current,[key]:value}));
  return <main className="loyalty-page">
    <a className="loyalty-back" href="/welcome">← Welcome to Paws & Brew</a>
    <section className="loyalty-card-shell">
      <span className="eyebrow dark">CELEBRATE WITH PAWS & BREW</span>
      {done?<><h1>Request received! 🎉</h1><p>Thank you. Our team will review your request and contact you to discuss availability and details.</p><a className="primary-btn" href="/welcome">Back to Welcome Hub</a></>:<>
        <h1>Bulk & special events</h1><p>Tell us what you’re planning. This is a request only; our team will contact you to confirm details and availability.</p>
        <form className="loyalty-form" onSubmit={submit}>
          <label>Service
            <select value={form.requestType} onChange={e=>change('requestType',e.target.value)}>
              <option value="coffee_bar">Coffee Bar</option><option value="cocktail_bar">Cocktail Bar</option><option value="grazing_table">Grazing Table</option><option value="bulk_order">Bulk Orders</option>
            </select>
          </label>
          <label>Full name<input required minLength={2} value={form.name} onChange={e=>change('name',e.target.value)} /></label>
          <label>Mobile number<input required type="tel" value={form.phone} onChange={e=>change('phone',e.target.value)} placeholder="09XX XXX XXXX"/></label>
          <label>Event / required date<input required type="date" value={form.date} onChange={e=>change('date',e.target.value)}/></label>
          <label>Preferred time<input required type="time" value={form.time} onChange={e=>change('time',e.target.value)}/></label>
          <label>Estimated guests / quantity<input required type="number" min="1" max="1000" value={form.guests} onChange={e=>change('guests',e.target.value)}/></label>
          <label>Event location / delivery address<input required value={form.location} onChange={e=>change('location',e.target.value)} placeholder="Complete address"/></label>
          <label>Details<textarea rows={4} value={form.details} onChange={e=>change('details',e.target.value)} placeholder="Tell us what you need, quantities, preferences, and other details."/></label>
          {error&&<p className="loyalty-error">{error}</p>}
          <button className="primary-btn" disabled={busy}>{busy?'Sending request…':'Send service request'}</button>
        </form>
      </>}
    </section>
  </main>;
}

function App() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [cart, setCart] = useState<Array<{ name: string; price: number; quantity: number }>>([]);
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderSending, setOrderSending] = useState(false);
  const [orderSubmitted, setOrderSubmitted] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [distanceBusy, setDistanceBusy] = useState(false);
  const [distanceError, setDistanceError] = useState('');
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<number | null>(null);
  const [deliveryFeeQuote, setDeliveryFeeQuote] = useState<number | null>(null);
  const [deliveryZone, setDeliveryZone] = useState('');
  const [deliveryQuoteNote, setDeliveryQuoteNote] = useState('');
  const [orderConfirmation, setOrderConfirmation] = useState<{
    orderReference: string; name: string; phone: string; method: string;
    address: string; notes: string; items: { name: string; price: number; quantity: number }[];
    subtotal: number;
  } | null>(null);
  const [orderForm, setOrderForm] = useState({
    name: '',
    phone: '',
    method: 'Delivery',
    address: '',
    streetAddress: '',
    barangay: '',
    city: '',
    landmark: '',
    notes: '',
  });
  const categories = useMemo(
    () => ['All', ...menu.map(section => section.category)],
    []
  );
  const visibleMenu =
    activeCategory === 'All'
      ? menu
      : menu.filter(section => section.category === activeCategory);

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const subtotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const deliveryFee = deliveryFeeQuote ?? 0;
  const orderTotal = subtotal + deliveryFee;

  function resetDeliveryQuote() {
    setDeliveryDistanceKm(null);
    setDeliveryFeeQuote(null);
    setDeliveryZone('');
    setDeliveryQuoteNote('');
    setDistanceError('');
  }

  async function calculateDeliveryFee() {
    const address = [orderForm.streetAddress, orderForm.barangay, orderForm.city, 'Laguna', 'Philippines'].map(value => String(value || '').trim()).filter(Boolean).join(', ');
    if (!orderForm.streetAddress.trim() || !orderForm.barangay.trim() || !orderForm.city.trim()) {
      setDistanceError('Please enter a complete delivery address first.');
      return;
    }
    setDistanceBusy(true);
    setDistanceError('');
    resetDeliveryQuote();
    try {
      const quoteResponse = await api.post('/api/delivery/quote', { address });
      const km = Number(quoteResponse.data?.distanceKm);
      const fee = Number(quoteResponse.data?.deliveryFee);
      const zone = String(quoteResponse.data?.deliveryZone || '');
      const quoteNote = String(quoteResponse.data?.quoteNote || '');
      if (!Number.isFinite(km) || !Number.isFinite(fee) || !zone) {
        throw new Error('The delivery quote could not be verified. Please try again or message us.');
      }
      setDeliveryDistanceKm(km);
      setDeliveryFeeQuote(fee);
      setDeliveryZone(zone);
      setDeliveryQuoteNote(quoteNote);
    } catch (error) {
      setDistanceError(error instanceof Error ? error.message : 'Could not calculate the delivery distance.');
    } finally {
      setDistanceBusy(false);
    }
  }

  function addToCart(name: string, price: number) {
    setCart(current => {
      const existing = current.find(item => item.name === name);
      if (existing) {
        return current.map(item => item.name === name
          ? { ...item, quantity: item.quantity + 1 }
          : item);
      }
      return [...current, { name, price, quantity: 1 }];
    });
  }

  function changeCartQuantity(name: string, amount: number) {
    setCart(current => current
      .map(item => item.name === name ? { ...item, quantity: item.quantity + amount } : item)
      .filter(item => item.quantity > 0));
  }

  async function submitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOrderSending(true);
    setOrderError('');
    try {
      const manualQuoteNeeded = orderForm.method === 'Delivery' && deliveryDistanceKm === null;
      const completeAddress = [orderForm.streetAddress, orderForm.barangay, orderForm.city, 'Laguna', 'Philippines'].map(value => String(value || '').trim()).filter(Boolean).join(', ');
      const response = await api.post('/api/orders', {
        ...orderForm,
        address: completeAddress,
        notes: [orderForm.notes.trim(), orderForm.landmark.trim() ? 'Nearest landmark: ' + orderForm.landmark.trim() : ''].filter(Boolean).join('\n'),
        items: cart.map(item => ({ name: item.name, price: item.price, quantity: item.quantity })),
        subtotal,
        deliveryFee,
        total: orderTotal,
        deliveryDistanceKm,
        deliveryZone,
        manualQuoteNeeded,
      });
      const savedOrderId = String(response.data?.orderId ?? '');
      const savedOrderReference = String(response.data?.orderReference ?? '');
      if (!savedOrderId || !savedOrderReference) {
        throw new Error('The saved order did not return its payment details. Please contact Paws & Brew before submitting again.');
      }
      setOrderReference(savedOrderReference);
      setOrderConfirmation({ orderReference: savedOrderReference, name: orderForm.name, phone: orderForm.phone, method: orderForm.method, address: completeAddress, notes: [orderForm.notes.trim(), orderForm.landmark.trim() ? 'Nearest landmark: ' + orderForm.landmark.trim() : ''].filter(Boolean).join('\n'), items: cart.map(item => ({ ...item })), subtotal });
      setOrderSubmitted(true);
      setCart([]);
    } catch (error) {
      setOrderError(error instanceof Error && error.message
        ? error.message
        : 'We could not submit your order. Please try again or message us.');
    } finally {
      setOrderSending(false);
    }
  }

  const normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";
  if (normalizedPath === "/staff" || normalizedPath === "/staff/index.html" || window.location.hash === "#staff") return <StaffDashboard />;
  if (normalizedPath === "/welcome") return <WelcomeHub />;
  if (normalizedPath === "/feedback") return <FeedbackPage />;
  if (normalizedPath === "/services") return <ServicesPage />;
  if (normalizedPath === "/loyalty/register" || normalizedPath === "/loyalty/card") return <LoyaltyPortal />;

  return (
    <div className="site-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Paws & Brew home">
          <img
            src="/resources/paws-and-brew-logo.png"
            alt="Official Paws & Brew logo"
          />
          <span>
            <strong>Paws & Brew</strong>
            <small>COFFEE · FOOD · COCKTAILS</small>
          </span>
        </a>
        <nav>
          <a href="#menu">Menu</a>
          <button className="nav-order" onClick={() => { setOrderOpen(true); setOrderSubmitted(false); }}>
            <ShoppingCart size={17} /> Order {cartCount > 0 ? `(${cartCount})` : 'online'}
          </button>
        </nav>
      </header>

      <main id="home">
        <section className="hero">
          <img className="hero-photo" src="/resources/cafe-seating.jpg" alt="The original Paws & Brew Cafe seating area" />
          <div className="hero-shade" />
          <div className="hero-content">
            <div className="eyebrow">
              <PawPrint size={16} /> ONLINE ORDERS & DELIVERY
            </div>
            <h1>
              Good coffee.
              <br />
              <em>Happy paws.</em>
            </h1>
            <p>
              From our beginnings at the cafe to your home today, enjoy freshly made coffee, good food, and cocktails delivered with care. We also bring our coffee and cocktail bar to your special occasions.
            </p>
            <div className="hero-actions">
              <a className="primary-btn" href="#menu">
                <ShoppingCart size={19} /> Order online
                <ArrowRight size={18} />
              </a>
              <a className="outline-btn" href="#menu">
                <ShoppingBag size={18} /> Browse menu
              </a>
            </div>
            <div className="hero-note">
              <span className="open-dot" /> Made fresh for your orders
            </div>
          </div>
        </section>

        <section className="intro-strip">
          <div>
            <Coffee />
            <span>
              <b>Good coffee</b>
              <small>Your favorite cup, made with care</small>
            </span>
          </div>
          <div>
            <PawPrint />
            <span>
              <b>Pet-friendly</b>
              <small>Ask about food and treats for your pets</small>
            </span>
          </div>
          <div>
            <Clock3 />
            <span>
              <b>Open daily</b>
              <small>11:00 AM – 11:00 PM</small>
            </span>
          </div>
        </section>

        <section className="menu-section" id="menu">
          <div className="section-heading">
            <span className="eyebrow dark">
              <PawPrint size={15} /> SOMETHING FOR EVERYONE
            </span>
            <h2>
              Find your new <em>favorite.</em>
            </h2>
            <p>
              Explore freshly made coffee, refreshing drinks, satisfying meals, and cocktails for your celebrations.
            </p>
          </div>
          <div className="category-tabs" aria-label="Menu categories">
            {categories.map(category => (
              <button
                key={category}
                className={activeCategory === category ? 'active' : ''}
                onClick={() => setActiveCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
          <div className="menu-grid">
            {visibleMenu.map(section => (
              <article className="menu-card" key={section.category}>
                <div className="menu-card-head">
                  <h3>{section.category}</h3>
                  <span>{section.items.length} items</span>
                </div>
                {section.note && <p className="menu-note">{section.note}</p>}
                <ul>
                  {section.items.map(([name, price, description]) => (
                    <li key={name as string}>
                      <span className="menu-item-name">{name}{description && <small className="menu-item-description">{description}</small>}</span>
                      <b>₱{Number(price)}</b>
                      <button
                        className="add-item-btn"
                        aria-label={`Add ${name} to cart`}
                        onClick={() => addToCart(String(name), Number(price))}
                      >
                        <Plus size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <div className="order-callout">
            <div>
              <span className="eyebrow">CRAVING SOMETHING?</span>
              <h3>Order straight from our menu.</h3>
              <p>Choose your favorites and place a delivery request. We’ll confirm your delivery charge and final total with you before payment.</p>
            </div>
            <div className="order-callout-actions">
              <button className="primary-btn" onClick={() => { setOrderOpen(true); setOrderSubmitted(false); }}>
                <ShoppingCart size={18} /> Start your order
              </button>
            </div>
          </div>
        </section>

        <section className="visit-section">
          <div className="visit-card">
            <Truck />
            <div>
              <b>Delivery arrangements</b>
              <p>Every order is freshly prepared from our kitchen and delivered with care. Our team will check your delivery location and confirm the delivery fee and final total with you before payment.</p>
            </div>
          </div>
          <div className="visit-card">
            <Clock3 />
            <div>
              <b>Opening hours</b>
              <p>Open daily · 11:00 AM – 11:00 PM</p>
            </div>
          </div>
          <div className="visit-card">
            <PawPrint />
            <div>
              <b>Food for your pets</b>
              <p>Ask us about available food and treats for your furry companions when you place your order.</p>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <img src="/resources/paws-and-brew-logo.png" alt="" />
        <p>Good coffee. Good food. Happier paws.</p>
        <a href={FACEBOOK} target="_blank" rel="noreferrer">
          Message us
        </a>
        <a href="/loyalty/register">Join our loyalty club</a>
        <small>Camella Milan, Cuyab, San Pedro, Laguna · Open daily, 11:00 AM – 11:00 PM</small>
        <small>© {new Date().getFullYear()} Paws & Brew</small>
      </footer>

      {orderOpen && (
        <div className="modal-backdrop" role="presentation" onClick={event => {
          if (event.target === event.currentTarget) setOrderOpen(false);
        }}>
          <div className="booking-modal order-modal" role="dialog" aria-modal="true" aria-labelledby="order-title">
            <button className="close-modal" onClick={() => setOrderOpen(false)} aria-label="Close"><X /></button>
            {!orderSubmitted ? (
              <>
                <span className="eyebrow dark"><ShoppingCart size={15} /> PAWS & BREW ONLINE ORDERING</span>
                <h2 id="order-title">Your order</h2>
                <p className="modal-sub">Add items, enter your complete delivery address, and calculate the road distance to see the delivery fee before submitting.</p>
                {cart.length === 0 ? (
                  <div className="empty-cart">
                    <ShoppingCart size={32} />
                    <b>Your cart is empty</b>
                    <p>Close this window and tap the plus button beside any menu item.</p>
                    <button className="primary-btn" type="button" onClick={() => setOrderOpen(false)}>Back to menu</button>
                  </div>
                ) : (
                  <>
                    <div className="cart-items">
                      {cart.map(item => (
                        <div className="cart-line" key={item.name}>
                          <div><b>{item.name}</b><small>₱{item.price} each</small></div>
                          <div className="quantity-control">
                            <button type="button" onClick={() => changeCartQuantity(item.name, -1)} aria-label={`Remove one ${item.name}`}><Minus size={14} /></button>
                            <b>{item.quantity}</b>
                            <button type="button" onClick={() => changeCartQuantity(item.name, 1)} aria-label={`Add one ${item.name}`}><Plus size={14} /></button>
                          </div>
                          <strong>₱{item.price * item.quantity}</strong>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={submitOrder}>
                      <label>Full name<input required value={orderForm.name} onChange={e => setOrderForm({ ...orderForm, name: e.target.value })} placeholder="Your name" /></label>
                      <label>Mobile number<input required type="tel" value={orderForm.phone} onChange={e => setOrderForm({ ...orderForm, phone: e.target.value })} placeholder="09XX XXX XXXX" /></label>
                      <div className="delivery-only-note">
                        <Truck size={19} />
                        <span><b>Delivery only</b><small>We deliver your order straight from our kitchen. Pickup is not available. Our team will confirm your delivery fee and final total with you before payment.</small></span>
                      </div>
                      {orderForm.method === 'Delivery' && (
                        <>
                          <div className="delivery-address-fields">
                            <p className="delivery-address-instruction">Please enter all delivery information below.</p>
                            <label>House number, street and subdivision<input required value={orderForm.streetAddress} onChange={e => { setOrderForm({ ...orderForm, streetAddress: e.target.value }); resetDeliveryQuote(); }} placeholder="e.g. Block 1 Lot 8, Sienna St., Camella Milan" /></label>
                            <label>Barangay<input required value={orderForm.barangay} onChange={e => { setOrderForm({ ...orderForm, barangay: e.target.value }); resetDeliveryQuote(); }} placeholder="Enter barangay" /></label>
                            <label>City or municipality<input required value={orderForm.city} onChange={e => { setOrderForm({ ...orderForm, city: e.target.value }); resetDeliveryQuote(); }} placeholder="e.g. San Pedro" /></label>
                            <label>Nearest landmark (optional)<input value={orderForm.landmark} onChange={e => setOrderForm({ ...orderForm, landmark: e.target.value })} placeholder="e.g. Near school, church or main gate" /></label>
                          </div>
                          <button className="distance-check-btn" type="button" onClick={calculateDeliveryFee} disabled={distanceBusy || !orderForm.streetAddress.trim() || !orderForm.barangay.trim() || !orderForm.city.trim()}>{distanceBusy ? 'Calculating road distance…' : 'Calculate delivery fee'}</button>
                          {distanceError && <p className="delivery-quote delivery-manual-alert">We were unable to automatically calculate the delivery fee for this address. You can try again or submit your order request. Our staff will manually calculate the delivery fee and confirm it with you before payment.</p>}
                          {deliveryDistanceKm !== null && <div className="delivery-distance-result"><b>Estimated driving distance: {deliveryDistanceKm.toFixed(2)} km</b>{deliveryDistanceKm > 4 ? <span>Beyond 4 km — delivery through Lalamove or Grab. The third-party rider fee will be quoted separately by our team.</span> : <span>Estimated delivery fee: {deliveryFeeQuote === 0 ? 'FREE' : '₱' + deliveryFeeQuote}</span>}<small>{deliveryQuoteNote || 'Based on the road route found for your address. Please check that the address details are correct.'}</small></div>}
                        </>
                      )}
                      <label>Order notes (optional)<textarea rows={2} value={orderForm.notes} onChange={e => setOrderForm({ ...orderForm, notes: e.target.value })} placeholder="Special instructions or preferences" /></label>
                      <div className="order-totals">
                        <div><span>Subtotal</span><b>₱{subtotal}</b></div>
                        <div><span>Road distance</span><b>{deliveryDistanceKm === null ? 'Calculate first' : deliveryDistanceKm.toFixed(2) + ' km'}</b></div>
                        <div><span>Delivery fee</span><b>{deliveryDistanceKm === null ? 'Not calculated' : deliveryDistanceKm > 4 ? 'Third-party quote' : deliveryFeeQuote === 0 ? 'FREE' : '₱' + deliveryFeeQuote}</b></div>
                        <div className="grand-total"><span>{deliveryDistanceKm !== null && deliveryDistanceKm > 4 ? 'Subtotal (rider fee separate)' : 'Estimated total'}</span><b>₱{orderTotal}</b></div>
                      </div>
                      <p className="confirmation-note">This is an order request, not a confirmed order. Our team will check availability and your delivery distance, confirm the delivery charge and final total, then send the GCash QR code. Please pay only after the final amount is confirmed.</p>
                      {orderError && <p className="form-error">{orderError} <a href={FACEBOOK} target="_blank" rel="noreferrer">Message us</a></p>}
                      <button className="primary-btn submit-btn" disabled={orderSending}>{orderSending ? 'Submitting order…' : 'Submit order request'} <ArrowRight size={18} /></button>
                    </form>
                  </>
                )}
              </>
            ) : (
              <div className="success-state">
                <CheckCircle2 size={48} />
                <h2>Your order number is ready!</h2>
                <p>Thank you, {orderConfirmation?.name || orderForm.name}. Your order request has been received.</p>
                <div className="order-reference-card"><span>YOUR ORDER NUMBER</span><strong>{orderConfirmation?.orderReference || orderReference}</strong></div>
                <p className="confirmation-note">Your order is not yet confirmed. Tap below to message us. Our team will confirm item availability and the delivery arrangements. We’ll send the GCash QR code once the final amount is confirmed.</p>
                <a className="primary-btn messenger-order-btn" href={FACEBOOK} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Message us to confirm delivery fee & total</a>
                <button className="text-btn" onClick={() => setOrderOpen(false)}>Close</button>
              </div>
            )}
          </div>
        </div>
      )}


    </div>
  );
}

export default App;
