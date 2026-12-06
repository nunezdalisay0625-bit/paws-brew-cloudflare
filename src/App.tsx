import { useEffect, useMemo, useState } from 'react';
import StaffDashboard from './StaffDashboard';
import PaymentInstructions from './PaymentInstructions';
import { api } from './lib/api';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Coffee,
  MapPin,
  PawPrint,
  ShoppingBag,
  ShoppingCart,
  Plus,
  Minus,
  Truck,
  Store,
  MessageCircle,
  X,
} from 'lucide-react';

const FACEBOOK = 'https://www.facebook.com/share/18MMXp3Dra/';

const menu: Array<{ category: string; note?: string; items: [string, number][] }> = [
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

function App() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [cart, setCart] = useState<Array<{ name: string; price: number; quantity: number }>>([]);
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderSending, setOrderSending] = useState(false);
  const [orderSubmitted, setOrderSubmitted] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoMessage, setPromoMessage] = useState('');
  const [deliveryQuote, setDeliveryQuote] = useState<{ distanceKm: number | null; fee: number | null; withinCamella: boolean; beyondRange: boolean; message: string } | null>(null);
  const [deliveryQuoteLoading, setDeliveryQuoteLoading] = useState(false);
  const [deliveryQuoteError, setDeliveryQuoteError] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [paymentOrder, setPaymentOrder] = useState<{
    orderId: string;
    orderReference: string;
    total: number;
    name: string;
    phone: string;
    method: string;
  } | null>(null);
  const [orderForm, setOrderForm] = useState({
    name: '',
    phone: '',
    method: 'Pickup',
    address: '',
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
  const deliveryFee = orderForm.method === 'Delivery' && !promoApplied ? (deliveryQuote?.fee ?? 0) : 0;
  const orderTotal = subtotal + deliveryFee;

  useEffect(() => {
    if (orderForm.method !== 'Delivery') {
      setDeliveryQuote(null); setDeliveryQuoteError(''); setDeliveryQuoteLoading(false); return;
    }
    const address = orderForm.address.trim();
    if (address.length < 8) { setDeliveryQuote(null); setDeliveryQuoteError(''); return; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setDeliveryQuoteLoading(true); setDeliveryQuoteError('');
      try {
        const response = await api.post('/api/delivery-quote', { address });
        if (!cancelled) setDeliveryQuote(response.data);
      } catch (error) {
        if (!cancelled) {
          setDeliveryQuote(null);
          setDeliveryQuoteError(error instanceof Error ? error.message : 'We could not calculate this delivery distance. Please message us on Facebook.');
        }
      } finally { if (!cancelled) setDeliveryQuoteLoading(false); }
    }, 650);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [orderForm.method, orderForm.address]);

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
      const response = await api.post('/api/orders', {
        promoCode: promoApplied ? promoCode : '',
        ...orderForm,
        items: cart.map(item => ({ name: item.name, price: item.price, quantity: item.quantity })),
        subtotal,
        deliveryFee,
        total: orderTotal,
      });
      const savedOrderId = String(response.data?.orderId ?? '');
      const savedOrderReference = String(response.data?.orderReference ?? '');
      if (!savedOrderId || !savedOrderReference) {
        throw new Error('The saved order did not return its payment details. Please contact Paws & Brew before submitting again.');
      }
      setOrderReference(savedOrderReference);
      setPaymentOrder({
        orderId: savedOrderId,
        orderReference: savedOrderReference,
        total: Number(response.data?.total ?? orderTotal),
        name: orderForm.name,
        phone: orderForm.phone,
        method: orderForm.method,
      });
      setOrderOpen(false);
      setCart([]);
    } catch (error) {
      setOrderError(error instanceof Error && error.message
        ? error.message
        : 'We could not submit your order. Please try again or message us on Facebook.');
    } finally {
      setOrderSending(false);
    }
  }

  const normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";
  if (normalizedPath === "/staff" || normalizedPath === "/staff/index.html" || window.location.hash === "#staff") return <StaffDashboard />;
  if (paymentOrder) return <PaymentInstructions order={paymentOrder} onBack={() => setPaymentOrder(null)} />;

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
            <small>CAMELLA MILAN · SAN PEDRO, LAGUNA</small>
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
        <section className="hero hero-simple">
          <div className="hero-content">
            <div className="eyebrow">
              <PawPrint size={16} /> CAMELLA MILAN · SAN PEDRO, LAGUNA
            </div>
            <h1>
              Good coffee.
              <br />
              <em>Happy paws.</em>
            </h1>
            <p>
              Enjoy good food, freshly made coffee, and cocktails delivered straight to your home. We also bring our coffee and cocktail bar to your special occasions.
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
              <span className="open-dot" /> Open daily · 11:00 AM – 11:00 PM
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
                  {section.items.map(([name, price]) => (
                    <li key={name as string}>
                      <span className="menu-item-name">{name}</span>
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
              <p>Choose your favorites, then select pickup or nearby delivery. Delivery has a flat ₱75 fee.</p>
            </div>
            <div className="order-callout-actions">
              <button className="primary-btn" onClick={() => { setOrderOpen(true); setOrderSubmitted(false); }}>
                <ShoppingCart size={18} /> Start your order
              </button>
              <a className="facebook-order-link" href={FACEBOOK} target="_blank" rel="noreferrer">
                <MessageCircle size={17} /> Bulk orders or questions? Chat with us
              </a>
            </div>
          </div>
        </section>

        <section className="space-section">
          <div className="space-copy">
            <span className="eyebrow dark">PAWS & BREW, AT YOUR PLACE</span>
            <h2>
              Good food.
              <br />
              <em>Great coffee & cocktails.</em>
            </h2>
            <p>
              Enjoy good food, great coffee, and refreshing cocktails straight at home. We also offer a coffee and cocktail bar for birthdays, parties, and all your special occasions.
            </p>
            <a className="primary-btn" href={FACEBOOK} target="_blank" rel="noreferrer">
              <MessageCircle size={18} /> Chat with us on Facebook <ArrowRight size={18} />
            </a>
          </div>
        </section>

        <section className="visit-section">
          <div className="visit-card">
            <MapPin />
            <div>
              <b>Find us</b>
              <p>
                <a
                  className="map-link"
                  href="https://www.google.com/maps/search/?api=1&query=Camella+Milan%2C+Cuyab%2C+San+Pedro%2C+Laguna%2C+Philippines"
                  target="_blank"
                  rel="noreferrer"
                >
                  Camella Milan, Cuyab, San Pedro, Laguna, Philippines
                </a>
                <a
                  className="map-directions-link"
                  href="https://www.google.com/maps/search/?api=1&query=Camella+Milan%2C+Cuyab%2C+San+Pedro%2C+Laguna%2C+Philippines"
                  target="_blank"
                  rel="noreferrer"
                >
                  Get directions <ArrowRight size={14} />
                </a>
              </p>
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
          Visit us on Facebook
        </a>
        <small>© {new Date().getFullYear()} Paws & Brew · San Pedro, Laguna</small>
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
                <p className="modal-sub">Add items from the menu, then send your order request. We'll text you to confirm availability and the final details.</p>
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
                      <label>Mobile number for SMS confirmation<input required type="tel"  value={orderForm.phone} onChange={e => setOrderForm({ ...orderForm, phone: e.target.value })} placeholder="09XX XXX XXXX" /></label>
                      <div className="fulfillment-options">
                        <label className={orderForm.method === 'Pickup' ? 'fulfillment-option selected' : 'fulfillment-option'}>
                          <input type="radio" name="fulfillment" value="Pickup" checked={orderForm.method === 'Pickup'} onChange={() => { setOrderForm({ ...orderForm, method: 'Pickup', address: '' }); setPromoApplied(false); setPromoMessage(''); }} />
                          <Store size={19} /><span><b>Pickup</b><small>Arrange a pickup time with us</small></span>
                        </label>
                        <label className={orderForm.method === 'Delivery' ? 'fulfillment-option selected' : 'fulfillment-option'}>
                          <input type="radio" name="fulfillment" value="Delivery" checked={orderForm.method === 'Delivery'} onChange={() => setOrderForm({ ...orderForm, method: 'Delivery' })} />
                          <Truck size={19} /><span><b>Delivery</b><small>Fee calculated by distance</small></span>
                        </label>
                      </div>
                      {orderForm.method === 'Delivery' && (
                        <div className="promo-code-field">
                          <label>Promo code<input value={promoCode} onChange={e => { setPromoCode(e.target.value); setPromoApplied(false); setPromoMessage(''); }} placeholder="Enter promo code" autoCapitalize="characters" /></label>
                          <button type="button" className="outline-btn" onClick={() => {
                            const normalized = promoCode.trim().replace(/[\s-]/g, '').toUpperCase();
                            if (normalized === 'RAINYPAWS') {
                              setPromoApplied(true);
                              setPromoMessage('Rainy Paws applied! Your delivery fee is free.');
                            } else {
                              setPromoApplied(false);
                              setPromoMessage(promoCode.trim() ? 'That promo code is not valid.' : 'Enter a promo code first.');
                            }
                          }}>Apply</button>
                          {promoMessage && <small className={promoApplied ? 'promo-success' : 'promo-error'}>{promoMessage}</small>}
                        </div>
                      )}
                      {orderForm.method === 'Delivery' && (
                        <label>Complete delivery address<input required value={orderForm.address} onChange={e => { setOrderForm({ ...orderForm, address: e.target.value }); setPromoApplied(false); }} placeholder="House number, street, subdivision, barangay, landmark" /></label>
                        <div className="delivery-quote" aria-live="polite">
                          {deliveryQuoteLoading && <span>Calculating delivery distance…</span>}
                          {!deliveryQuoteLoading && deliveryQuote && <><b>{deliveryQuote.message}</b>{deliveryQuote.distanceKm !== null && <small>Estimated driving distance: {deliveryQuote.distanceKm.toFixed(1)} km</small>}</>}
                          {!deliveryQuoteLoading && deliveryQuoteError && <span className="delivery-quote-error">{deliveryQuoteError}</span>}
                          {!deliveryQuote && !deliveryQuoteLoading && !deliveryQuoteError && <span>Enter your address to calculate your delivery fee.</span>}
                        </div>
                      )}
                      <label>Order notes (optional)<textarea rows={2} value={orderForm.notes} onChange={e => setOrderForm({ ...orderForm, notes: e.target.value })} placeholder="Special instructions or preferences" /></label>
                      <div className="order-totals">
                        <div><span>Subtotal</span><b>₱{subtotal}</b></div>
                        <div><span>Delivery fee</span><b>{promoApplied && orderForm.method === 'Delivery' ? '₱0 (promo)' : deliveryQuote?.beyondRange ? 'Contact us' : deliveryQuote ? `₱${deliveryFee}` : 'Calculating…'}</b></div>
                        <div className="grand-total"><span>Estimated total</span><b>₱{orderTotal}</b></div>
                      </div>
                      <p className="confirmation-note">Your order is a request only. Please wait for our SMS confirmation before considering it accepted. We will confirm item availability and the final amount.</p>
                      {orderError && <p className="form-error">{orderError} <a href={FACEBOOK} target="_blank" rel="noreferrer">Message us</a></p>}
                      <button className="primary-btn submit-btn" disabled={orderSending || (orderForm.method === 'Delivery' && (!deliveryQuote || deliveryQuoteLoading || deliveryQuote.beyondRange || !!deliveryQuoteError))}>{orderSending ? 'Submitting order…' : 'Submit order request'} <ArrowRight size={18} /></button>
                    </form>
                  </>
                )}
              </>
            ) : (
              <div className="success-state">
                <CheckCircle2 size={48} />
                <h2>Order request received!</h2>
                <p>Thank you, {orderForm.name}. Your order reference is <b>{orderReference || 'pending'}</b>. We will text {orderForm.phone} to confirm availability and the final total. Please wait for our SMS before heading over or expecting delivery.</p>
                <a className="primary-btn" href={FACEBOOK} target="_blank" rel="noreferrer">Chat with us on Facebook</a>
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
