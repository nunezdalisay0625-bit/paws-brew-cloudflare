import { buildPushPayload } from '@block65/webcrypto-web-push';
const MENU = new Map([
['Americano',69],['Spanish Latte',89],['Caramel Macchiato',89],['French Vanilla',89],['White Chocolate Mocha',89],['Mocha',89],['Drip Coffee',89],['Egg Coffee',120],
['Sparkling Blueberry',69],['Sparkling Lychee',69],['Sparkling Mango',69],
['Strawberry Milkshake',95],['Blueberry Milkshake',95],['Lychee Milkshake',95],['Mango Milkshake',95],['Mixed Berries Milkshake',125],
['Margarita',205],['Tequila Sunrise',205],['Blue Splash',205],['Tequila Mojito (Blueberry)',205],['Tequila Mojito (Strawberry)',205],['Tequila Mojito (Lime)',205],
['Chocolate Heaven Waffles',149],['Blueberry Waffles',149],['Strawberry Waffles',149],['Cheesy Chicken Empanada',105],['Nachos (Solo)',70],['Nachos (Family)',150],['Chicken Wrap',149],['Cheesy Beef Quesadilla (3 pcs)',149],['Soft Tacos (3 pcs)',149],
['Mango Kani Salad Bowl',169],['Waldorf Salad Bowl',169],['Chicken Caesar Salad Bowl',169],
['Hungarian Sausage',180],
['Chicken Popcorn – Honey Sriracha',180],
['Chicken Popcorn – Four Seasons',180],
['Chicken Popcorn – Spicy Texas BBQ',180]
]);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const fail=(error,status=400)=>json({ok:false,error},status);
const normPhone=v=>String(v||'').replace(/[\s()-]/g,'');
const validPhone=v=>/^09\d{9}$/.test(v)||/^639\d{9}$/.test(v)||/^\+639\d{9}$/.test(v);
const uuid=()=>crypto.randomUUID();
const stamp=()=>new Date().toISOString();
const mapOrder=r=>({...r,orderReference:r.order_reference,items:JSON.parse(r.items_json||'[]'),deliveryFee:r.delivery_fee,paymentMethod:r.payment_method,paymentStatus:r.payment_status,gcashReferenceNumber:r.gcash_reference_number,paymentReferenceSubmittedAt:r.payment_reference_submitted_at,paymentVerifiedAt:r.payment_verified_at,deliveryZone:r.delivery_zone,deliveryDistanceKm:r.delivery_distance_km,createdAt:r.created_at});
const mapReservation=r=>({...r,pets:!!r.pets,requestType:r.request_type,location:r.location,details:r.details,createdAt:r.created_at});
const encoder=new TextEncoder();
const sessionCookieName='pb_staff_session';
const sessionLifetimeSeconds=43200;
function staffAllowlist(){
 return new Set(['nikka.lizardo@gmail.com','nunezdalisay0625@gmail.com']);
}
async function passwordDigest(value){
 const key=await crypto.subtle.importKey('raw',encoder.encode(value),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode('paws-brew-staff-login-v1'),iterations:150000,hash:'SHA-256'},key,256);
 return Array.from(new Uint8Array(bits),byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function sha256Hex(value){
 const digest=await crypto.subtle.digest('SHA-256',encoder.encode(value));
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function constantTimeEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);
 return mismatch===0;
}
function sessionToken(request){
 const cookie=request.headers.get('Cookie')||'';
 const pair=cookie.split(';').map(part=>part.trim()).find(part=>part.startsWith(sessionCookieName+'='));
 return pair?decodeURIComponent(pair.slice(sessionCookieName.length+1)):'';
}
async function ensureSessionTable(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS paws_brew_staff_sessions (session_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)").run();
}
async function staffUser(request,env){
 if(!env.DB)return null;
 const token=sessionToken(request);if(!token)return null;
 try{
  const hash=await sha256Hex(token);
  const row=await env.DB.prepare('SELECT email, expires_at FROM paws_brew_staff_sessions WHERE session_hash=?').bind(hash).first();
  if(!row)return null;
  if(Date.parse(row.expires_at)<=Date.now()){
   await env.DB.prepare('DELETE FROM paws_brew_staff_sessions WHERE session_hash=?').bind(hash).run();
   return null;
  }
  const email=String(row.email||'').trim().toLowerCase();
  if(!staffAllowlist().has(email))return null;
  return {email,name:email.split('@')[0]};
 }catch{return null;}
}
async function ensurePushTable(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS paws_brew_push_subscriptions (endpoint TEXT PRIMARY KEY, email TEXT NOT NULL, subscription_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
}
async function notifyStaff(env,notification){
 if(!env.DB||!env.VAPID_PUBLIC_KEY||!env.VAPID_PRIVATE_KEY||!env.VAPID_SUBJECT)return;
 try{
  await ensurePushTable(env.DB);
  const {results=[]}=await env.DB.prepare('SELECT endpoint, subscription_json FROM paws_brew_push_subscriptions').all();
  const vapid={subject:env.VAPID_SUBJECT,publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY};
  await Promise.allSettled(results.map(async row=>{
   try{
    const subscription=JSON.parse(row.subscription_json);
    const payload=await buildPushPayload({data:notification,options:{ttl:300,urgency:'high'}},subscription,vapid);
    const response=await fetch(subscription.endpoint,{...payload,signal:AbortSignal.timeout(8000)});
    if(response.status===404||response.status===410)await env.DB.prepare('DELETE FROM paws_brew_push_subscriptions WHERE endpoint=?').bind(row.endpoint).run();
    else if(!response.ok)console.error('Push delivery failed with status',response.status);
   }catch(error){console.error('Push delivery failed',error);}
  }));
 }catch(error){console.error('Could not send staff push notifications',error);}
}
function scheduleStaffNotification(ctx,env,notification){ 
 const task=notifyStaff(env,notification); 
 if(ctx&&typeof ctx.waitUntil==='function')ctx.waitUntil(task); 
 else task.catch(error=>console.error('Background push notification failed',error)); 
} 
async function body(request){try{return await request.json()}catch{return null}}

const loyaltyPrizes=[
 {key:'free_coffee',name:'Free coffee',initial:15},
 {key:'free_drink',name:'Free drink of choice',initial:15},
 {key:'discount_10',name:'10% off on next order',initial:10},
 {key:'discount_20',name:'20% off on next order',initial:10}
];
const OWNER_EMAIL='nunezdalisay0625@gmail.com';
async function ensureLoyaltyTables(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS paws_brew_loyalty_cards (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, stamps INTEGER NOT NULL DEFAULT 0, scratch_balance INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS paws_brew_loyalty_stamp_log (id TEXT PRIMARY KEY, card_id TEXT NOT NULL, awarded_by TEXT NOT NULL, created_at TEXT NOT NULL)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS paws_brew_loyalty_inventory (prize_key TEXT PRIMARY KEY, prize_name TEXT NOT NULL, remaining INTEGER NOT NULL, updated_at TEXT NOT NULL)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS paws_brew_loyalty_rewards (id TEXT PRIMARY KEY, card_id TEXT NOT NULL, prize_key TEXT NOT NULL, prize_name TEXT NOT NULL, created_at TEXT NOT NULL, redeemed_at TEXT, redeemed_by TEXT)").run();
 try{await db.prepare('ALTER TABLE paws_brew_loyalty_rewards ADD COLUMN redeemed_at TEXT').run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
 try{await db.prepare('ALTER TABLE paws_brew_loyalty_rewards ADD COLUMN redeemed_by TEXT').run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
 for(const prize of loyaltyPrizes){
  await db.prepare('INSERT OR IGNORE INTO paws_brew_loyalty_inventory (prize_key,prize_name,remaining,updated_at) VALUES (?,?,?,?)').bind(prize.key,prize.name,prize.initial,stamp()).run();
 }
}
async function tokenHash(value){return sha256Hex(value);}
function makeToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');}
async function getLoyaltyCard(db,token){
 if(!token||token.length>200)return null;
 const hash=await tokenHash(token);
 return db.prepare('SELECT id,name,phone,email,stamps,scratch_balance,created_at FROM paws_brew_loyalty_cards WHERE token_hash=?').bind(hash).first();
}


export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url),path=url.pathname,method=request.method;
  if(method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':url.origin,'Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
  if(path==='/api/_healthcheck')return json({ok:true,service:'paws-brew-menu',database:!!env.DB,timezone:'Asia/Manila'});
  if(path==='/api/auth/config'&&method==='GET')return json({clientId:env.GOOGLE_CLIENT_ID||''});
  if(path==='/api/auth/google'&&method==='POST'){
   if(!env.DB)return fail('Staff login is unavailable because the Pages D1 database binding DB is not configured.',503);
   if(!env.GOOGLE_CLIENT_ID)return fail('Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID to Cloudflare Pages secrets.',503);
   const input=await body(request)||{},credential=String(input.credential||'');
   if(!credential||credential.length>10000)return fail('Google did not return a valid sign-in credential.',400);
   let identity;
   try{
    const verification=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(credential));
    if(!verification.ok)return fail('Google could not verify this sign-in. Please try again.',401);
    identity=await verification.json();
   }catch{return fail('Google sign-in could not reach Google for verification. Please try again.',502);}
   const email=String(identity.email||'').trim().toLowerCase();
   const expiresAtSeconds=Number(identity.exp||0);
   if(identity.aud!==env.GOOGLE_CLIENT_ID||identity.email_verified!=='true'||expiresAtSeconds<=Math.floor(Date.now()/1000)){
    return fail('Google sign-in verification failed. Please select your authorized Google account.',401);
   }
   if(!staffAllowlist().has(email))return fail('This Google account is not on the authorized staff list.',403);
   await ensureSessionTable(env.DB);
   const bytes=crypto.getRandomValues(new Uint8Array(32));
   const token=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
   const tokenHash=await sha256Hex(token),createdAt=stamp(),sessionExpiresAt=new Date(Date.now()+sessionLifetimeSeconds*1000).toISOString();
   await env.DB.prepare('INSERT INTO paws_brew_staff_sessions (session_hash,email,expires_at,created_at) VALUES (?,?,?,?)').bind(tokenHash,email,sessionExpiresAt,createdAt).run();
   return new Response(JSON.stringify({ok:true,user:{email,name:String(identity.name||email.split('@')[0])}}),{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Set-Cookie':sessionCookieName+'='+encodeURIComponent(token)+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+sessionLifetimeSeconds}});
  }
  if(path==='/api/auth/logout'&&method==='POST'){
   if(env.DB){
    const token=sessionToken(request);
    if(token){try{const hash=await sha256Hex(token);await env.DB.prepare('DELETE FROM paws_brew_staff_sessions WHERE session_hash=?').bind(hash).run()}catch{}}
   }
   return new Response(JSON.stringify({ok:true}),{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Set-Cookie':sessionCookieName+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'}});
  }
  if(path==='/api/staff/me'&&method==='GET'){
   const user=await staffUser(request,env);
   return user?json({user}):fail('Staff access required. Please sign in.',401);
  }
   
   if(path==='/api/feedback'&&method==='POST'){
   if(!env.DB)return fail('Feedback is temporarily unavailable.',503);
   await env.DB.prepare("CREATE TABLE IF NOT EXISTS paws_brew_feedback (id TEXT PRIMARY KEY, name TEXT NOT NULL, rating INTEGER NOT NULL, message TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
   const input=await body(request)||{},name=String(input.name||'').trim(),message=String(input.message||'').trim(),rating=Number(input.rating),type=String(input.type||'review');
   if(name.length<2||name.length>100||!Number.isInteger(rating)||rating<1||rating>5||message.length<5||message.length>3000||!['review','complaint'].includes(type))return fail('Please enter your name, a 1–5 star rating, and feedback of at least 5 characters.');
   const id=uuid(),created=stamp();
   await env.DB.prepare('INSERT INTO paws_brew_feedback (id,name,rating,message,type,status,created_at,updated_at) VALUES (?,?,?,?,?,\'new\',?,?)').bind(id,name,rating,message,type,created,created).run();
   scheduleStaffNotification(ctx,env,{title:'New customer '+type,body:name+' · '+rating+'/5 stars',data:{url:'/staff',type:'feedback'}});
   return json({ok:true,id},201);
  }
  if(path==='/api/loyalty/register'&&method==='POST'){
    if(!env.DB)return fail('Loyalty registration is temporarily unavailable.',503);
    await ensureLoyaltyTables(env.DB);
    const input=await body(request)||{},name=String(input.name||'').trim(),phone=normPhone(input.phone),email=String(input.email||'').trim().toLowerCase();
    if(name.length<2||name.length>100||!validPhone(phone)||email.length>160||(email&&(!email.includes('@')||!String(email.split('@')[1]||'').includes('.'))))return fail('Enter your full name, a valid Philippine mobile number, and a valid email if provided.');
    const duplicate=await env.DB.prepare('SELECT id FROM paws_brew_loyalty_cards WHERE phone=?').bind(phone).first();
    if(duplicate)return fail('A loyalty card is already registered with this mobile number. Please use your existing card link or contact Paws & Brew.',409);
    const id=uuid(),token=makeToken(),created=stamp();
    await env.DB.prepare('INSERT INTO paws_brew_loyalty_cards (id,token_hash,name,phone,email,stamps,scratch_balance,created_at,updated_at) VALUES (?,?,?,?,?,0,0,?,?)').bind(id,await tokenHash(token),name,phone,email,created,created).run();
    return json({ok:true,card:{id,name,phone,email,stamps:0,scratchBalance:0},token},201);
   }
   if(path==='/api/loyalty/card'&&method==='GET'){
    if(!env.DB)return fail('Loyalty cards are temporarily unavailable.',503);
    await ensureLoyaltyTables(env.DB);
    const card=await getLoyaltyCard(env.DB,url.searchParams.get('token')||'');
    if(!card)return fail('This loyalty card link is invalid. Please use the private link sent after registration.',404);
    const {results:rewards=[]}=await env.DB.prepare('SELECT id,prize_name,created_at,redeemed_at FROM paws_brew_loyalty_rewards WHERE card_id=? ORDER BY created_at DESC').bind(card.id).all();
    const stampCount=await env.DB.prepare('SELECT COUNT(*) AS total FROM paws_brew_loyalty_stamp_log WHERE card_id=?').bind(card.id).first();
    return json({ok:true,card:{...card,scratchBalance:Number(card.scratch_balance||0),totalStamps:Number(stampCount?.total||0)},rewards});
   }
   if(path==='/api/loyalty/scratch'&&method==='POST'){
    if(!env.DB)return fail('Scratch cards are temporarily unavailable.',503);
    await ensureLoyaltyTables(env.DB);
    const input=await body(request)||{},card=await getLoyaltyCard(env.DB,String(input.token||''));
    if(!card)return fail('Your loyalty card could not be verified.',404);
    if(Number(card.scratch_balance||0)<1)return fail('You do not have an unlocked scratch card yet.',409);
    const {results:available=[]}=await env.DB.prepare('SELECT prize_key,prize_name,remaining FROM paws_brew_loyalty_inventory WHERE remaining>0').all();
    const total=available.reduce((sum,row)=>sum+Number(row.remaining||0),0);
    if(total<1)return fail('All scratch-card prizes have been claimed. Please check back when new prizes are added.',409);
    let pick=Math.floor(Math.random()*total),chosen=available[0];
    for(const row of available){pick-=Number(row.remaining||0);if(pick<0){chosen=row;break;}}
    const updated=await env.DB.prepare('UPDATE paws_brew_loyalty_inventory SET remaining=remaining-1,updated_at=? WHERE prize_key=? AND remaining>0').bind(stamp(),chosen.prize_key).run();
    if(!updated.meta.changes)return fail('That prize was just claimed. Please try again.',409);
    const rewardId=uuid(),created=stamp();
    await env.DB.prepare('INSERT INTO paws_brew_loyalty_rewards (id,card_id,prize_key,prize_name,created_at) VALUES (?,?,?,?,?)').bind(rewardId,card.id,chosen.prize_key,chosen.prize_name,created).run();
    await env.DB.prepare('UPDATE paws_brew_loyalty_cards SET scratch_balance=scratch_balance-1,updated_at=? WHERE id=? AND scratch_balance>0').bind(created,card.id).run();
    const fresh=await env.DB.prepare('SELECT stamps,scratch_balance FROM paws_brew_loyalty_cards WHERE id=?').bind(card.id).first();
    return json({ok:true,reward:{id:rewardId,prizeName:chosen.prize_name,createdAt:created},card:{stamps:fresh.stamps,scratchBalance:fresh.scratch_balance}});
   }

   if(path==='/api/delivery/quote'&&method==='POST'){
   const input=await body(request)||{},address=String(input.address||'').trim();
   if(address.length<8||address.length>500)return fail('Please enter a complete delivery address, including barangay and city or municipality.',400);
   const apiKey=env.GOOGLE_MAPS_API_KEY;
   // Camella Milan is the kitchen's own subdivision. Add its locality explicitly
   // when customers enter an internal street/lot without the city and province.
   const isCamellaMilan=/camella\\s+milan/i.test(address);
   const query=isCamellaMilan?address+', Camella Milan, San Pedro, Laguna, Philippines':address+', Philippines';
   let destination=null,geocoderUsed='';
   // Google Maps Demo Key supports Geocoding API v4 and Routes Compute Routes for prototyping.
   if(apiKey){
    try{
     const geo=await fetch('https://geocode.googleapis.com/v4/geocode/address/'+encodeURIComponent(query)+'?regionCode=PH&languageCode=en',{headers:{'X-Goog-Api-Key':apiKey,'Accept':'application/json'},signal:AbortSignal.timeout(12000)});
     const data=await geo.json();
     const loc=data?.results?.[0]?.location;
     if(geo.ok&&Number.isFinite(Number(loc?.latitude))&&Number.isFinite(Number(loc?.longitude))){
      destination={lat:Number(loc.latitude),lon:Number(loc.longitude)};geocoderUsed='Google Maps';
     }else console.error('Google Geocoding returned no usable result',geo.status,data?.error?.message||'No match');
    }catch(error){console.error('Google Geocoding request failed',error);}
   }
   // Keep the existing public geocoders as a no-cost fallback while the demo key is being tested.
   if(!destination){
    try{
     const photon=await fetch('https://photon.komoot.io/api/?limit=10&lang=en&q='+encodeURIComponent(query),{headers:{'Accept':'application/json'},signal:AbortSignal.timeout(12000)});
     if(photon.ok){
      const data=await photon.json(),features=Array.isArray(data?.features)?data.features:[];
      const feature=features.find(item=>String(item?.properties?.country||'').toLowerCase().includes('philippines'));
      if(feature?.geometry?.coordinates?.length>=2){destination={lon:Number(feature.geometry.coordinates[0]),lat:Number(feature.geometry.coordinates[1])};geocoderUsed='Photon';}
     }
    }catch(error){console.error('Photon address lookup failed',error);}
   }
   if(!destination){
    try{
     const geo=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&countrycodes=ph&addressdetails=1&q='+encodeURIComponent(query),{headers:{'User-Agent':'PawsAndBrewDelivery/1.2 (customer delivery distance lookup)','Accept':'application/json'},signal:AbortSignal.timeout(12000)});
     if(geo.ok){
      const matches=await geo.json(),match=Array.isArray(matches)?matches.find(item=>Number.isFinite(Number(item?.lon))&&Number.isFinite(Number(item?.lat))):null;
      if(match){destination={lon:Number(match.lon),lat:Number(match.lat)};geocoderUsed='Nominatim';}
     }
    }catch(error){console.error('Nominatim address lookup failed',error);}
   }
   if(!destination)return fail('We could not find this address on the map. Please include the barangay and city or municipality, then try again.',422);
   let meters=null,routeService='';
   if(apiKey){
    try{
     const route=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':'routes.distanceMeters,routes.duration'},body:JSON.stringify({
      origin:{location:{latLng:{latitude:14.374373,longitude:121.054880}}},
      destination:{location:{latLng:{latitude:destination.lat,longitude:destination.lon}}},
      travelMode:'DRIVE',routingPreference:'TRAFFIC_UNAWARE',computeAlternativeRoutes:false,languageCode:'en',units:'METRIC'
     }),signal:AbortSignal.timeout(15000)});
     const data=await route.json(),candidate=Number(data?.routes?.[0]?.distanceMeters);
     if(route.ok&&Number.isFinite(candidate)&&candidate>0){meters=candidate;routeService='Google Maps Routes';}
     else console.error('Google Routes returned no usable route',route.status,data?.error?.message||'No route');
    }catch(error){console.error('Google Routes request failed',error);}
   }
   // Backup routing providers keep checkout usable if the demo quota or Google service is unavailable.
   if(meters===null){
    const coordinates='121.054880,14.374373;'+destination.lon+','+destination.lat;
    const routeUrls=[
     'https://router.project-osrm.org/route/v1/driving/'+coordinates+'?overview=false&steps=false',
     'https://routing.openstreetmap.de/routed-car/route/v1/driving/'+coordinates+'?overview=false&steps=false'
    ];
    for(const routeUrl of routeUrls){
     try{
      const route=await fetch(routeUrl,{headers:{'Accept':'application/json'},signal:AbortSignal.timeout(15000)});
      if(!route.ok)continue;
      const data=await route.json(),candidate=Number(data?.routes?.[0]?.distance);
      if(Number.isFinite(candidate)&&candidate>0){meters=candidate;routeService=routeUrl.includes('routing.openstreetmap.de')?'OpenStreetMap routing':'OSRM';break;}
     }catch(error){console.error('Backup driving route lookup failed',error);}
    }
   }
   if(meters===null)return fail('We found the address, but driving-route services are temporarily unavailable. Please try again shortly or submit for a manual delivery quote.',502);
   const km=meters/1000;
   let fee=0,zone='within_1km';
   if(km>4){zone='beyond_4km';}
   else if(km>3){zone='from_3_1_to_4km';fee=95;}
   else if(km>2){zone='from_2_1_to_3km';fee=85;}
   else if(km>1){zone='from_1_2_to_2km';fee=75;}
   return json({ok:true,distanceKm:km,deliveryFee:fee,deliveryZone:zone,geocoder:geocoderUsed,routeService,quoteNote:'Road-route estimate to the matched map location. Please make sure the address, barangay, and city or municipality are correct.'});
  }
  if(path==='/api/orders'&&method==='POST'){
   if(!env.DB)return fail('Online ordering is temporarily unavailable because the Pages D1 database binding DB is not configured.',503);
   const input=await body(request);if(!input)return fail('Invalid order request.');
   const name=String(input.name||'').trim(),phone=normPhone(input.phone),methodChoice='Delivery';
   if(name.length<2||name.length>100||!validPhone(phone))return fail('Enter your name and a valid Philippine mobile number.');
   const address=String(input.address||'').trim(),notes=String(input.notes||'').trim(),raw=Array.isArray(input.items)?input.items:[];
   if(!raw.length||raw.length>40)return fail('Your cart is empty or contains too many items.');
   const items=[];for(const item of raw){const itemName=String(item.name||'').trim(),price=MENU.get(itemName),quantity=Number(item.quantity);if(price===undefined||!Number.isInteger(quantity)||quantity<1||quantity>50)return fail('One or more order items are invalid. Refresh the menu and try again.');items.push({name:itemName,price,quantity});}
   if(!address)return fail('Please enter your complete delivery address.');
   const distanceRaw=input.deliveryDistanceKm,hasDistance=distanceRaw!==null&&distanceRaw!==undefined&&Number.isFinite(Number(distanceRaw))&&Number(distanceRaw)>0&&Number(distanceRaw)<=100;
   const distanceKm=hasDistance?Number(distanceRaw):null,zone=hasDistance?String(input.deliveryZone||''):'manual_quote_required';
   const expectedZone=hasDistance?(distanceKm>4?'beyond_4km':distanceKm>3?'from_3_1_to_4km':distanceKm>2?'from_2_1_to_3km':distanceKm>1?'from_1_2_to_2km':'within_1km'):'manual_quote_required';
   const fixedFees={within_1km:0,from_1_2_to_2km:75,from_2_1_to_3km:85,from_3_1_to_4km:95,beyond_4km:0};
   if(hasDistance&&(zone!==expectedZone||Number(input.deliveryFee)!==fixedFees[expectedZone]))return fail('The delivery distance or fee is invalid. Please calculate the delivery fee again.');
   try{await env.DB.prepare('ALTER TABLE paws_brew_orders ADD COLUMN delivery_zone TEXT').run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
   try{await env.DB.prepare('ALTER TABLE paws_brew_orders ADD COLUMN delivery_distance_km REAL').run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
   const subtotal=items.reduce((sum,x)=>sum+x.price*x.quantity,0),deliveryFee=hasDistance?fixedFees[expectedZone]:0,total=subtotal+deliveryFee;
   const id=uuid(),orderReference='PB-'+Date.now().toString(36).toUpperCase(),createdAt=stamp();
   const paymentStatus=!hasDistance||expectedZone==='beyond_4km'?'awaiting_delivery_fee':'awaiting_payment';
   await env.DB.prepare('INSERT INTO paws_brew_orders (id,order_reference,name,phone,method,address,notes,items_json,subtotal,delivery_fee,total,status,payment_method,payment_status,gcash_reference_number,created_at,delivery_zone,delivery_distance_km) VALUES (?,?,?,?,?,?,?,?,?,?,?,\'pending_confirmation\',\'Manual QR\',?,?,?, ?,?)').bind(id,orderReference,name,phone,methodChoice,address,notes,JSON.stringify(items),subtotal,deliveryFee,total,paymentStatus,'',createdAt,expectedZone,distanceKm).run();
   scheduleStaffNotification(ctx,env,{title:'New Paws & Brew order',body:name+' · '+methodChoice+' · '+orderReference,data:{url:'/staff',type:'order'}});
   return json({ok:true,orderId:id,orderReference,total,deliveryFee,deliveryZone:expectedZone,deliveryDistanceKm:distanceKm,status:'pending_confirmation',paymentStatus,manualQuoteRequired:!hasDistance},201);
  }
  const payMatch=path.match(/^\/api\/orders\/([^/]+)\/payment-reference$/);
  if(payMatch&&method==='POST'){
   if(!env.DB)return fail('Payment reference submission is temporarily unavailable because the Pages D1 database binding DB is not configured.',503);
   const input=await body(request)||{},phone=normPhone(input.phone),ref=String(input.referenceNumber||'').replace(/\s+/g,'');
   if(!validPhone(phone)||!/^[A-Za-z0-9-]{6,30}$/.test(ref))return fail('Enter a valid GCash payment reference number.');
   const row=await env.DB.prepare('SELECT * FROM paws_brew_orders WHERE id=?').bind(payMatch[1]).first();
   if(!row)return fail('Order not found.',404);if(normPhone(row.phone)!==phone)return fail('Order details could not be verified.',403);if(row.payment_status==='verified')return fail('Payment already verified.',409);
   await env.DB.prepare('UPDATE paws_brew_orders SET gcash_reference_number=?,payment_status=\'pending_verification\',payment_reference_submitted_at=? WHERE id=?').bind(ref,stamp(),payMatch[1]).run();
   return json({ok:true,orderReference:row.order_reference,paymentStatus:'pending_verification'});
  }
  if(path.startsWith('/api/staff/')){
   if(!env.DB)return fail('Staff dashboard is unavailable because the Pages D1 database binding DB is not configured.',503);
   const user=await staffUser(request,env);
   if(!user)return fail('Staff access required. Please sign in.',401);
   
    if(path==='/api/staff/loyalty/inventory'&&method==='GET'){
     await ensureLoyaltyTables(env.DB);
     const {results=[]}=await env.DB.prepare('SELECT prize_key AS prizeKey,prize_name AS prizeName,remaining,updated_at AS updatedAt FROM paws_brew_loyalty_inventory ORDER BY prize_key').all();
     return json({inventory:results,owner:user.email===OWNER_EMAIL});
    }
    if(path==='/api/staff/loyalty/inventory'&&method==='PUT'){
     if(user.email!==OWNER_EMAIL)return fail('Only the loyalty program owner can change scratch-card inventory.',403);
     await ensureLoyaltyTables(env.DB);
     const input=await body(request)||{},key=String(input.prizeKey||''),add=Number(input.addQuantity);
     if(!loyaltyPrizes.some(item=>item.key===key)||!Number.isInteger(add)||add<1||add>500)return fail('Choose a prize and enter an additional quantity from 1 to 500.');
     await env.DB.prepare('UPDATE paws_brew_loyalty_inventory SET remaining=remaining+?,updated_at=? WHERE prize_key=?').bind(add,stamp(),key).run();
     const row=await env.DB.prepare('SELECT prize_key AS prizeKey,prize_name AS prizeName,remaining FROM paws_brew_loyalty_inventory WHERE prize_key=?').bind(key).first();
     return json({ok:true,inventory:row});
    }


    const loyaltyRewardParts=path.startsWith('/api/staff/loyalty/rewards/')?path.slice('/api/staff/loyalty/rewards/'.length).split('/'):[];
    if(loyaltyRewardParts.length===2&&loyaltyRewardParts[1]==='redeem'&&method==='PUT'){
     if(user.email!==OWNER_EMAIL)return fail('Only the loyalty program owner can mark rewards as redeemed.',403);
     await ensureLoyaltyTables(env.DB);
     const result=await env.DB.prepare('UPDATE paws_brew_loyalty_rewards SET redeemed_at=?,redeemed_by=? WHERE id=? AND redeemed_at IS NULL').bind(stamp(),user.email,loyaltyRewardParts[0]).run();
     if(!result.meta.changes)return fail('Reward not found or already redeemed.',409);
     return json({ok:true,rewardId:loyaltyRewardParts[0],redeemed:true});
    }
    if(path==='/api/staff/loyalty/recover'&&method==='POST'){
     if(user.email!==OWNER_EMAIL)return fail('Only the loyalty program owner can search for customers and recover card links.',403);
     await ensureLoyaltyTables(env.DB);
     const input=await body(request)||{},phone=normPhone(input.phone);
     if(!validPhone(phone))return fail('Enter the customer mobile number used during registration.');
     const card=await env.DB.prepare('SELECT id,name,phone,email,stamps,scratch_balance AS scratchBalance,created_at AS createdAt FROM paws_brew_loyalty_cards WHERE phone=?').bind(phone).first();
     if(!card)return fail('No loyalty card was found for that mobile number.',404);
     const token=makeToken(),updatedAt=stamp();
     await env.DB.prepare('UPDATE paws_brew_loyalty_cards SET token_hash=?,updated_at=? WHERE id=?').bind(await tokenHash(token),updatedAt,card.id).run();
     const {results:rewards=[]}=await env.DB.prepare('SELECT id,prize_name AS prizeName,created_at AS createdAt,redeemed_at AS redeemedAt FROM paws_brew_loyalty_rewards WHERE card_id=? ORDER BY created_at DESC').bind(card.id).all();
     return json({ok:true,card,rewards,token,owner:true});
    }
    const loyaltyParts=path.startsWith('/api/staff/loyalty/')?path.slice('/api/staff/loyalty/'.length).split('/'):[];
    if(loyaltyParts.length===1&&method==='GET'){
     await ensureLoyaltyTables(env.DB);
     const card=await env.DB.prepare('SELECT id,name,phone,email,stamps,scratch_balance AS scratchBalance,created_at AS createdAt FROM paws_brew_loyalty_cards WHERE id=?').bind(loyaltyParts[0]).first();
     if(!card)return fail('Loyalty card not found.',404);
     const {results:rewards=[]}=await env.DB.prepare('SELECT id,prize_name AS prizeName,created_at AS createdAt,redeemed_at AS redeemedAt FROM paws_brew_loyalty_rewards WHERE card_id=? ORDER BY created_at DESC').bind(loyaltyParts[0]).all();
     return json({card,rewards,owner:user.email===OWNER_EMAIL});
    }
    if(loyaltyParts.length===2&&loyaltyParts[1]==='stamp'&&method==='POST'){
     if(user.email!==OWNER_EMAIL)return fail('Only the loyalty program owner can award loyalty stamps.',403);
     await ensureLoyaltyTables(env.DB);
     const card=await env.DB.prepare('SELECT id,stamps,scratch_balance FROM paws_brew_loyalty_cards WHERE id=?').bind(loyaltyParts[0]).first();
     if(!card)return fail('Loyalty card not found.',404);
     const next=Number(card.stamps||0)+1,unlocked=next>=10?1:0,stamps=next>=10?0:next,created=stamp();
     await env.DB.prepare('UPDATE paws_brew_loyalty_cards SET stamps=?,scratch_balance=scratch_balance+?,updated_at=? WHERE id=?').bind(stamps,unlocked,created,card.id).run();
     await env.DB.prepare('INSERT INTO paws_brew_loyalty_stamp_log (id,card_id,awarded_by,created_at) VALUES (?,?,?,?)').bind(uuid(),card.id,user.email,created).run();
     return json({ok:true,cardId:card.id,stamps,scratchBalance:Number(card.scratch_balance||0)+unlocked,scratchUnlocked:!!unlocked});
    }
    if(path==='/api/staff/push/config'&&method==='GET'){
    return json({publicKey:env.VAPID_PUBLIC_KEY||''});
   }
   if(path==='/api/staff/push/subscribe'&&method==='POST'){
    if(!env.VAPID_PUBLIC_KEY||!env.VAPID_PRIVATE_KEY||!env.VAPID_SUBJECT)return fail('Push notifications are not configured on the server yet.',503);
    const input=await body(request)||{},subscription=input.subscription;
    if(!subscription||typeof subscription.endpoint!=='string'||!subscription.endpoint.startsWith('https://')||typeof subscription.keys?.p256dh!=='string'||typeof subscription.keys?.auth!=='string')return fail('The browser returned an invalid push subscription.');
    await ensurePushTable(env.DB);
    const now=stamp();
    await env.DB.prepare('INSERT INTO paws_brew_push_subscriptions (endpoint,email,subscription_json,created_at,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET email=excluded.email,subscription_json=excluded.subscription_json,updated_at=excluded.updated_at').bind(subscription.endpoint,user.email,JSON.stringify(subscription),now,now).run();
    return json({ok:true,enabled:true});
   }
   if(path==='/api/staff/feedback'&&method==='GET'){
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS paws_brew_feedback (id TEXT PRIMARY KEY, name TEXT NOT NULL, rating INTEGER NOT NULL, message TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
    const {results=[]}=await env.DB.prepare('SELECT id,name,rating,message,type,status,created_at AS createdAt,updated_at AS updatedAt FROM paws_brew_feedback ORDER BY created_at DESC LIMIT 500').all();
    return json({feedback:results});
   }
   const feedbackMatch=path.match(/^\/api\/staff\/feedback\/([^/]+)$/);
   if(feedbackMatch&&method==='PUT'){
    const input=await body(request)||{},status=String(input.status||'');
    if(!['new','under_review','resolved','approved_for_posting','published'].includes(status))return fail('Invalid feedback status.');
    const result=await env.DB.prepare('UPDATE paws_brew_feedback SET status=?,updated_at=? WHERE id=?').bind(status,stamp(),feedbackMatch[1]).run();
    if(!result.meta.changes)return fail('Feedback not found.',404);
    return json({ok:true,id:feedbackMatch[1],status});
   }
   if(path==='/api/staff/orders'&&method==='GET'){
    try{await env.DB.prepare('ALTER TABLE paws_brew_orders ADD COLUMN delivery_zone TEXT').run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
    const {results=[]}=await env.DB.prepare('SELECT * FROM paws_brew_orders ORDER BY created_at DESC LIMIT 500').all();return json({orders:results.map(mapOrder),nextToken:null});
   }
   if(path==='/api/staff/reservations'&&method==='GET'){
    for(const [column,type] of [['request_type','TEXT'],['location','TEXT'],['details','TEXT']]){
     try{await env.DB.prepare('ALTER TABLE paws_brew_reservations ADD COLUMN '+column+' '+type).run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
    }
    const {results=[]}=await env.DB.prepare('SELECT * FROM paws_brew_reservations ORDER BY created_at DESC LIMIT 500').all();return json({reservations:results.map(mapReservation),nextToken:null});
   }
   if(path==='/api/staff/reservations'&&method==='POST'){
    for(const [column,type] of [['request_type','TEXT'],['location','TEXT'],['details','TEXT']]){
     try{await env.DB.prepare('ALTER TABLE paws_brew_reservations ADD COLUMN '+column+' '+type).run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
    }
    const input=await body(request)||{},requestType=String(input.requestType||''),name=String(input.name||'').trim(),phone=normPhone(input.phone),date=String(input.date||''),time=String(input.time||''),location=String(input.location||'').trim(),details=String(input.details||'').trim(),guests=Number(input.guests||1);
    if(!['coffee_bar','bulk_order'].includes(requestType))return fail('Choose a valid service request type.');
    if(name.length<2||!validPhone(phone)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||location.length<3||details.length<3||!Number.isInteger(guests)||guests<1||guests>10000)return fail('Please check the customer name, mobile number, date, time, location, quantity, and request details.');
    const id=uuid(),created=stamp();
    await env.DB.prepare('INSERT INTO paws_brew_reservations (id,name,phone,date,time,guests,pets,notes,status,created_at,request_type,location,details) VALUES (?,?,?,?,?,?,0,?,?,?, ?,?,?)').bind(id,name,phone,date,time,guests,details,'pending',created,requestType,location,details).run();
    return json({ok:true,id,status:'pending',requestType},201);
   }
   const deliveryFeeRoute=path.match(/^\/api\/staff\/orders\/([^/]+)\/delivery-fee$/);
   if(deliveryFeeRoute&&method==='PUT'){
    const input=await body(request)||{},fee=Number(input.deliveryFee),zone=String(input.deliveryZone||'');
    if(!Number.isInteger(fee)||fee<0||fee>10000)return fail('Enter a valid delivery fee.');
    if(!['within_1km','from_1_2_to_2km','from_2_1_to_3km','from_3_1_to_4km','beyond_4km'].includes(zone))return fail('Choose a valid delivery zone.');
    const fixedFees={within_1km:0,from_1_2_to_2km:75,from_2_1_to_3km:85,from_3_1_to_4km:95};
    if(Object.prototype.hasOwnProperty.call(fixedFees,zone)&&fee!==fixedFees[zone])return fail('The delivery fee does not match the selected distance zone.');
    try{await env.DB.prepare('ALTER TABLE paws_brew_orders ADD COLUMN delivery_zone TEXT').run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
    const row=await env.DB.prepare('SELECT * FROM paws_brew_orders WHERE id=?').bind(deliveryFeeRoute[1]).first();
    if(!row)return fail('Order not found.',404);
    if(row.method!=='Delivery')return fail('A delivery fee can only be added to delivery orders.',409);
    if(row.payment_status==='verified')return fail('Payment has already been marked received.',409);
    const total=Number(row.subtotal||0)+fee;
    await env.DB.prepare('UPDATE paws_brew_orders SET delivery_fee=?,delivery_zone=?,total=?,payment_status=\'awaiting_payment\' WHERE id=?').bind(fee,zone,total,deliveryFeeRoute[1]).run();
    return json({ok:true,id:deliveryFeeRoute[1],deliveryFee:fee,deliveryZone:zone,total,paymentStatus:'awaiting_payment'});
   }
   const verify=path.match(/^\/api\/staff\/orders\/([^/]+)\/payment$/);
   if(verify&&method==='PUT'){
    const row=await env.DB.prepare('SELECT * FROM paws_brew_orders WHERE id=?').bind(verify[1]).first();if(!row)return fail('Order not found.',404);if(!['awaiting_payment','pending_verification'].includes(row.payment_status))return fail('Confirm the delivery fee and send the customer the payment QR code before marking payment received.',409);
    await env.DB.prepare('UPDATE paws_brew_orders SET payment_status=\'verified\',payment_verified_at=? WHERE id=?').bind(stamp(),verify[1]).run();return json({ok:true,id:verify[1],paymentStatus:'verified'});
   }
   const order=path.match(/^\/api\/staff\/orders\/([^/]+)$/);
   if(order&&method==='PUT'){
    const input=await body(request)||{},status=String(input.status||''),valid=['pending_confirmation','confirmed','preparing','out_for_delivery','ready','completed','cancelled'];if(!valid.includes(status))return fail('Invalid order status.');
    const row=await env.DB.prepare('SELECT * FROM paws_brew_orders WHERE id=?').bind(order[1]).first();if(!row)return fail('Order not found.',404);
    if(row.payment_status!=='verified'&&!['pending_confirmation','cancelled'].includes(status))return fail('Confirm the customer payment before moving this order forward.',409);
    await env.DB.prepare('UPDATE paws_brew_orders SET status=? WHERE id=?').bind(status,order[1]).run();return json({ok:true,id:order[1],status});
   }
   const reservation=path.match(/^\/api\/staff\/reservations\/([^/]+)$/);
   if(reservation&&method==='PUT'){
    const input=await body(request)||{},status=String(input.status||''),valid=['pending','confirmed','in_progress','completed','cancelled'];if(!valid.includes(status))return fail('Invalid reservation status.');
    const result=await env.DB.prepare('UPDATE paws_brew_reservations SET status=? WHERE id=?').bind(status,reservation[1]).run();if(!result.meta.changes)return fail('Reservation not found.',404);return json({ok:true,id:reservation[1],status});
   }
   return fail('Staff endpoint not found.',404);
  }
  if(path==='/api/reservations'&&method==='POST'){
   if(!env.DB)return fail('Service requests are temporarily unavailable because the database is not configured.',503);
   for(const [column,type] of [['request_type','TEXT'],['location','TEXT'],['details','TEXT']]){
    try{await env.DB.prepare('ALTER TABLE paws_brew_reservations ADD COLUMN '+column+' '+type).run();}catch(error){if(!String(error).toLowerCase().includes('duplicate column'))throw error;}
   }
   const input=await body(request)||{},requestType=String(input.requestType||'coffee_bar'),name=String(input.name||'').trim(),phone=normPhone(input.phone),date=String(input.date||''),time=String(input.time||''),guests=Number(input.guests),location=String(input.location||'').trim(),details=String(input.details||input.notes||'').trim(),pets=false;
   if(!['coffee_bar','cocktail_bar','grazing_table','bulk_order'].includes(requestType)||name.length<2||name.length>100||!validPhone(phone)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!Number.isInteger(guests)||guests<1||guests>1000||location.length<4||location.length>500||details.length>3000)return fail('Please check your service request details.');
   const id=uuid(),created=stamp();
   await env.DB.prepare("INSERT INTO paws_brew_reservations (id,request_type,name,phone,date,time,guests,pets,location,details,notes,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?, 'pending',?)").bind(id,requestType,name,phone,date,time,guests,0,location,details,details,created).run();
   scheduleStaffNotification(ctx,env,{title:'New Paws & Brew service request',body:requestType.replace('_',' ')+' · '+name+' · '+date,data:{url:'/staff',type:'reservation'}});
   return json({ok:true,id,status:'pending'},201);
  }
  return fail('Not found.',404);
 }
};
